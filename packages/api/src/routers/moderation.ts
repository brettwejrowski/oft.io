import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../trpc.js";
import { moderationListingSchema, moderationCommentSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeListing, serializeLocation, serializeComment, serializeUser } from "../serialize.js";

async function requireModerator(userId: string, communityId: string) {
  const isModerator = await prisma.moderator.findUnique({
    where: { userId_communityId: { userId, communityId } },
  });
  if (!isModerator) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of this community" });
  }
}

// The single moderator-only view backing the review panel (GLOSSARY.md,
// Moderator: "after-the-fact" - there's no approval queue, this is just
// every Listing/Comment in the Community, newest first, so a Moderator
// can skim recent activity and remove anything bad. Deliberately its own
// enriched shapes (creator/author attached) rather than widening the
// public listByCommunity/listByListing endpoints just for this.
export const moderationRouter = router({
  review: protectedProcedure
    .input(z.object({ communityId: z.string() }))
    .output(z.object({ listings: z.array(moderationListingSchema), comments: z.array(moderationCommentSchema) }))
    .query(async ({ input, ctx }) => {
      await requireModerator(ctx.user.id, input.communityId);

      const [listings, comments] = await Promise.all([
        prisma.listing.findMany({
          where: { communityId: input.communityId, deletedAt: null },
          include: { location: { include: { externalLinks: true } }, createdBy: true },
          orderBy: { createdAt: "desc" },
        }),
        prisma.comment.findMany({
          where: { listing: { communityId: input.communityId, deletedAt: null } },
          include: {
            user: true,
            listing: { include: { location: { include: { externalLinks: true } } } },
          },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      return {
        listings: listings.map((l) => ({
          ...serializeListing(l),
          location: serializeLocation(l.location),
          createdBy: serializeUser(l.createdBy),
        })),
        comments: comments.map((c) => ({
          ...serializeComment(c),
          user: serializeUser(c.user),
          listing: { ...serializeListing(c.listing), location: serializeLocation(c.listing.location) },
        })),
      };
    }),
});
