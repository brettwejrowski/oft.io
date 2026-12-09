import http from "node:http";
import { createHTTPHandler } from "@trpc/server/adapters/standalone";
import { appRouter } from "./router.js";
import { createContext } from "./context.js";
import {
  buildLogoutCookie,
  buildSessionCookie,
  devMintUser,
  publicUserFrom,
  signSession,
  upsertUserFromGoogleProfile,
  verifyGoogleIdToken,
} from "./auth.js";

const trpcHandler = createHTTPHandler({ router: appRouter, createContext });

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

// Plain HTTP (not tRPC procedures) - logging in happens before a session
// exists, so these can't go through the authenticated-context machinery
// the rest of the API uses.
const authRoutes: Record<string, (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>> = {
  "/auth/google": async (req, res) => {
    const body = (await readJsonBody(req)) as { idToken?: string };
    if (!body.idToken) return sendJson(res, 400, { error: "idToken is required" });

    const profile = await verifyGoogleIdToken(body.idToken);
    const user = await upsertUserFromGoogleProfile(profile);
    const token = signSession(user.id);
    res.setHeader("Set-Cookie", buildSessionCookie(token));
    sendJson(res, 200, { user: publicUserFrom(user), token });
  },

  // Dev-only: mints a session without a real Google token, so the
  // curl-based smoke test doesn't need a browser. Disabled in production
  // (devMintUser throws there).
  "/auth/dev": async (req, res) => {
    const body = (await readJsonBody(req)) as { email?: string; name?: string };
    if (!body.email || !body.name) return sendJson(res, 400, { error: "email and name are required" });

    const user = await devMintUser({ email: body.email, name: body.name });
    const token = signSession(user.id);
    res.setHeader("Set-Cookie", buildSessionCookie(token));
    sendJson(res, 200, { user: publicUserFrom(user), token });
  },

  "/auth/logout": async (_req, res) => {
    res.setHeader("Set-Cookie", buildLogoutCookie());
    sendJson(res, 200, { ok: true });
  },
};

// Dev (ALLOWED_ORIGINS unset): reflects the request's Origin so the Expo
// web client (localhost:8081, or whatever port Metro picks) can call this
// server with credentials (the session cookie), with zero config needed.
// Production (ALLOWED_ORIGINS set): only reflects an Origin that's in the
// comma-separated allowlist, instead of reflecting every caller.
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(",").map((o) => o.trim());

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = req.headers.origin;
  if (origin && (!allowedOrigins || allowedOrigins.includes(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

const server = http.createServer((req, res) => {
  setCorsHeaders(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const path = (req.url ?? "/").split("?")[0];
  const route = path ? authRoutes[path] : undefined;
  if (route) {
    route(req, res).catch((err) => {
      console.error(err);
      sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
    });
    return;
  }
  trpcHandler(req, res);
});

const port = Number(process.env.PORT ?? 4000);
server.listen(port);
console.log(`@oft/api dev server listening on http://localhost:${port}`);
console.log(`Try: curl "http://localhost:${port}/community.search?input=%7B%7D"`);
