import { publicProcedure, router } from "../trpc.js";
import { isAdminEmail } from "../auth.js";
import { meSchema } from "../schemas.js";

export const userRouter = router({
  // null when logged out - browsing/searching never require auth.
  // meSchema strips googleId (an internal lookup key) the same way
  // publicUserSchema does, but - unlike publicUserSchema - keeps email and
  // adds isAdmin, since this is the caller looking at their OWN account,
  // not another user's public profile.
  me: publicProcedure.output(meSchema.nullable()).query(({ ctx }) => {
    if (!ctx.user) return null;
    return { ...ctx.user, email: ctx.user.email ?? null, isAdmin: isAdminEmail(ctx.user.email) };
  }),
});
