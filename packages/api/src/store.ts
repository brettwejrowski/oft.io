import { prisma } from "@oft/db";
import type { User } from "./schemas.js";

export { prisma };

// DEVIATION: everything except `users` below is now Prisma-backed
// (packages/db). `users` stays an in-memory Map, kept deliberately
// out of scope here, because packages/api/src/context.ts does a
// synchronous `store.users.get(id)` lookup and is owned by a parallel
// effort wiring up real Google OAuth - touching context.ts would
// conflict with that work. This demo user also exists as a real
// `users` table row (see packages/db/prisma/seed.ts) so FK references
// from Listing/Vote/Comment/Moderator resolve correctly; reconcile this
// Map away once the auth work lands a real session-backed lookup.
export const store = {
  users: new Map<string, User>([["user_demo", { id: "user_demo", displayName: "Demo User", avatarUrl: null }]]),
};
