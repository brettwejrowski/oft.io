import type { IncomingMessage } from "node:http";
import jwt from "jsonwebtoken";
import { parse as parseCookies, serialize as serializeCookie } from "cookie";
import { OAuth2Client } from "google-auth-library";
import { store } from "./store.js";
import type { PublicUser, User } from "./schemas.js";

// Mirrors publicUserSchema.omit({ googleId: true }) for the plain-HTTP
// /auth/* responses, which bypass tRPC's `.output()` zod stripping.
export function publicUserFrom(user: User): PublicUser {
  const { googleId: _googleId, ...publicUser } = user;
  return publicUser;
}

export const SESSION_COOKIE_NAME = "oft_session";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;

// A real secret is required in production; local dev gets a fixed
// fallback so `pnpm dev` works with zero env setup (see README.md).
const SESSION_JWT_SECRET = process.env.SESSION_JWT_SECRET ?? "dev-insecure-secret-do-not-use-in-production";
if (process.env.NODE_ENV === "production" && !process.env.SESSION_JWT_SECRET) {
  throw new Error("SESSION_JWT_SECRET must be set in production");
}

let googleClient: OAuth2Client | undefined;
function getGoogleClient(): OAuth2Client {
  if (!GOOGLE_CLIENT_ID) {
    throw new Error("GOOGLE_CLIENT_ID is not set - required to verify Google ID tokens");
  }
  googleClient ??= new OAuth2Client(GOOGLE_CLIENT_ID);
  return googleClient;
}

export interface GoogleProfile {
  googleId: string;
  email: string | undefined;
  name: string;
  picture: string | null;
}

// Verifies a Google ID token (the standard "Sign in with Google" client
// flow - web via Google Identity Services, native via expo-auth-session).
// Delegates signature/issuer/audience/expiry checks to google-auth-library
// rather than hand-rolling JWKS verification.
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleProfile> {
  const ticket = await getGoogleClient().verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.sub) {
    throw new Error("Invalid Google ID token: missing subject");
  }
  return {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name ?? payload.email ?? "Unnamed User",
    picture: payload.picture ?? null,
  };
}

function findUserByGoogleId(googleId: string): User | undefined {
  for (const user of store.users.values()) {
    if (user.googleId === googleId) return user;
  }
  return undefined;
}

// Upserts a User from a verified Google profile. Writes directly to the
// shared `store.users` Map (exported by store.ts) rather than editing
// store.ts itself - that file is owned by the parallel Postgres-migration
// effort; this is the same pattern store.ts's own helpers (e.g.
// communityBySlug) already use, just defined in this module instead.
export function upsertUserFromGoogleProfile(profile: GoogleProfile): User {
  const existing = findUserByGoogleId(profile.googleId);
  if (existing) return existing;

  const user: User = {
    id: `user_${crypto.randomUUID()}`,
    displayName: profile.name,
    avatarUrl: profile.picture,
    googleId: profile.googleId,
  };
  store.users.set(user.id, user);
  return user;
}

// Dev-only escape hatch: mints a User + session without a real Google
// token, so the existing curl-based smoke-test flow keeps working without
// a browser. Gated off in production.
export function devMintUser(input: { email: string; name: string }): User {
  if (process.env.NODE_ENV === "production") {
    throw new Error("devMintUser is disabled in production");
  }
  return upsertUserFromGoogleProfile({
    googleId: `dev:${input.email}`,
    email: input.email,
    name: input.name,
    picture: null,
  });
}

export function signSession(userId: string): string {
  return jwt.sign({ sub: userId }, SESSION_JWT_SECRET, { expiresIn: "30d" });
}

function verifySessionToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, SESSION_JWT_SECRET);
    if (typeof payload === "object" && typeof payload.sub === "string") {
      return payload.sub;
    }
    return null;
  } catch {
    return null;
  }
}

// Cookie first (web), falling back to `Authorization: Bearer <token>`
// (native clients, which can't rely on cookies the same way).
function getSessionToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice("Bearer ".length);
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = parseCookies(cookieHeader);
    if (cookies[SESSION_COOKIE_NAME]) return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

// Web clients get the session via an httpOnly cookie; native clients (no
// shared cookie jar with a browser-based OAuth popup) get the same token
// back in the JSON body and send it as `Authorization: Bearer <token>`.
export function buildSessionCookie(token: string): string {
  return serializeCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: THIRTY_DAYS_SECONDS,
  });
}

export function buildLogoutCookie(): string {
  return serializeCookie(SESSION_COOKIE_NAME, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

export function getUserFromRequest(req: IncomingMessage): User | null {
  const token = getSessionToken(req);
  if (!token) return null;
  const userId = verifySessionToken(token);
  if (!userId) return null;
  return store.users.get(userId) ?? null;
}
