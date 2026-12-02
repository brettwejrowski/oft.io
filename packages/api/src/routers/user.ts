import { publicProcedure, router } from "../trpc.js";
import { userSchema } from "../schemas.js";

export const userRouter = router({
  // null when logged out - browsing/searching never require auth.
  me: publicProcedure.output(userSchema.nullable()).query(({ ctx }) => ctx.user),
});
