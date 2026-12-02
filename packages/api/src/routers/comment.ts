import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { commentSchema } from "../schemas.js";
import { store } from "../store.js";

export const commentRouter = router({
  // Flat only (Q6) - no parentId, no threading.
  listByListing: publicProcedure
    .input(z.object({ listingId: z.string() }))
    .output(z.array(commentSchema))
    .query(({ input }) => {
      return [...store.comments.values()].filter((c) => c.listingId === input.listingId);
    }),

  create: protectedProcedure
    .input(z.object({ listingId: z.string(), body: z.string().min(1) }))
    .output(commentSchema)
    .mutation(({ input, ctx }) => {
      if (!store.listings.has(input.listingId)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
      }
      const comment = {
        id: `comment_${crypto.randomUUID()}`,
        listingId: input.listingId,
        userId: ctx.user.id,
        body: input.body,
        createdAt: new Date().toISOString(),
      };
      store.comments.set(comment.id, comment);
      return comment;
    }),
});
