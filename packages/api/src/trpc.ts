import { initTRPC, TRPCError } from "@trpc/server";
import type { Context } from "./context.js";
import { isAdminEmail } from "./auth.js";

const t = initTRPC.context<Context>().create();

export const router = t.router;
export const publicProcedure = t.procedure;

// Login is required for contributing/voting/commenting/moderating/creating
// communities, but not for browsing/searching (see GLOSSARY.md, User).
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

// Site-wide admin, distinct from the per-community Moderator role - an
// email allowlist (ADMIN_EMAILS), not a stored role (see
// docs/design/MODERATION_AND_ADMIN.md). Used by the community-approval
// and report-review queues.
export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!isAdminEmail(ctx.user.email)) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});
