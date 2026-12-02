import { router } from "./trpc.js";
import { communityRouter } from "./routers/community.js";
import { locationRouter } from "./routers/location.js";
import { listingRouter } from "./routers/listing.js";
import { voteRouter } from "./routers/vote.js";
import { commentRouter } from "./routers/comment.js";
import { searchRouter } from "./routers/search.js";
import { userRouter } from "./routers/user.js";

export const appRouter = router({
  community: communityRouter,
  location: locationRouter,
  listing: listingRouter,
  vote: voteRouter,
  comment: commentRouter,
  search: searchRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;
