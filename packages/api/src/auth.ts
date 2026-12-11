import type { IncomingMessage } from "node:http";
import jwt from "jsonwebtoken";
import { parse as parseCookies, serialize as serializeCookie } from "cookie";
import { OAuth2Client } from "google-auth-library";
import { prisma } from "./store.js";
import { serializeUser } from "./serialize.js";
import type { PublicUser, User } from "./schemas.js";

// Mirrors publicUserSchema.omit({ googleId: true, email: true }) for the
// plain-HTTP /auth/* responses, which bypass tRPC's `.output()` zod
// stripping.
export function publicUserFrom(user: User): PublicUser {
  const { googleId: _googleId, email: _email, ...publicUser } = user;
  return publicUser;
}

// Comma-separated allowlist, same parsing convention as ALLOWED_ORIGINS
// (server.ts). Unset means no admins at all, not "everyone is an admin".
const ADMIN_EMAILS = process.env.ADMIN_EMAILS?.split(",").map((e) => e.trim().toLowerCase());

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email || !ADMIN_EMAILS) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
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

// Upserts a User from a verified Google profile into Postgres, keyed on
// the unique googleId column (see packages/db's add_user_google_id
// migration).
export async function upsertUserFromGoogleProfile(profile: GoogleProfile): Promise<User> {
  const user = await prisma.user.upsert({
    where: { googleId: profile.googleId },
    update: { displayName: profile.name, avatarUrl: profile.picture, email: profile.email ?? null },
    create: {
      id: `user_${crypto.randomUUID()}`,
      googleId: profile.googleId,
      displayName: profile.name,
      avatarUrl: profile.picture,
      email: profile.email ?? null,
    },
  });
  return serializeUser(user);
}

// Dev-only escape hatch: mints a User + session without a real Google
// token, so the existing curl-based smoke-test flow keeps working without
// a browser. Gated off in production.
export async function devMintUser(input: { email: string; name: string }): Promise<User> {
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

export async function getUserFromRequest(req: IncomingMessage): Promise<User | null> {
  const token = getSessionToken(req);
  if (!token) return null;
  const userId = verifySessionToken(token);
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  return user ? serializeUser(user) : null;
}
