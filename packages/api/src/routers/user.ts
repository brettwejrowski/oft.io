import { publicProcedure, router } from "../trpc.js";
import { publicUserSchema } from "../schemas.js";

export const userRouter = router({
  // null when logged out - browsing/searching never require auth.
  // publicUserSchema strips googleId - that's an internal lookup key, not
  // profile data a client should ever see.
  me: publicProcedure.output(publicUserSchema.nullable()).query(({ ctx }) => ctx.user),
});
