import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { commentSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeComment } from "../serialize.js";

export const commentRouter = router({
  // Flat only (Q6) - no parentId, no threading.
  listByListing: publicProcedure
    .input(z.object({ listingId: z.string() }))
    .output(z.array(commentSchema))
    .query(async ({ input }) => {
      const comments = await prisma.comment.findMany({ where: { listingId: input.listingId } });
      return comments.map(serializeComment);
    }),

  create: protectedProcedure
    .input(z.object({ listingId: z.string(), body: z.string().min(1) }))
    .output(commentSchema)
    .mutation(async ({ input, ctx }) => {
      const listing = await prisma.listing.findUnique({ where: { id: input.listingId } });
      if (!listing || listing.deletedAt) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
      }
      const comment = await prisma.comment.create({
        data: { listingId: input.listingId, userId: ctx.user.id, body: input.body },
      });
      return serializeComment(comment);
    }),

  // After-the-fact moderation (same pattern as listing.ts's remove): any
  // Moderator of the Comment's Listing's Community can remove it.
  remove: protectedProcedure
    .input(z.object({ commentId: z.string() }))
    .output(z.void())
    .mutation(async ({ input, ctx }) => {
      const comment = await prisma.comment.findUnique({ where: { id: input.commentId }, include: { listing: true } });
      if (!comment) throw new TRPCError({ code: "NOT_FOUND" });
      const isModerator = await prisma.moderator.findUnique({
        where: { userId_communityId: { userId: ctx.user.id, communityId: comment.listing.communityId } },
      });
      if (!isModerator) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of this community" });
      }
      await prisma.comment.delete({ where: { id: input.commentId } });
    }),
});
