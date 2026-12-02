import type { CreateHTTPContextOptions } from "@trpc/server/adapters/standalone";
import { store } from "./store.js";

// Placeholder auth: reads a plain user id header instead of verifying a
// Google OAuth session. Swap this for real session verification when
// Google OAuth (ADR-0003) is wired up - the shape (ctx.user is a User | null)
// is what the rest of the router depends on, not how it's populated.
export function createContext({ req }: CreateHTTPContextOptions) {
  const userId = req.headers["x-user-id"];
  const user = typeof userId === "string" ? store.users.get(userId) ?? null : null;
  return { user };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
