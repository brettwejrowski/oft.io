import type { CreateHTTPContextOptions } from "@trpc/server/adapters/standalone";
import { getUserFromRequest } from "./auth.js";

// Verifies the session cookie/Authorization header set by the /auth/*
// endpoints (server.ts) and resolves it to a User (see auth.ts). Browsing
// and searching never require this to succeed - ctx.user is simply null.
export function createContext({ req }: CreateHTTPContextOptions) {
  const user = getUserFromRequest(req);
  return { user };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
