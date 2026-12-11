import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { listingSchema, listingWithLocationSchema, mapBoundsSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeListing, serializeLocation } from "../serialize.js";
import { canViewCommunity } from "../communityAccess.js";

export const listingRouter = router({
  // Map-viewport query: all Listings for one Community, optionally
  // restricted to the visible bounding box (Q16: plain lat/lng, no PostGIS).
  listByCommunity: publicProcedure
    .input(z.object({ communityId: z.string(), bounds: mapBoundsSchema.optional() }))
    .output(z.array(listingWithLocationSchema))
    .query(async ({ input, ctx }) => {
      // A PENDING/REJECTED Community's Listings are gated the same as the
      // Community itself (see docs/design/MODERATION_AND_ADMIN.md) - a
      // single status gate, not a second per-listing review queue.
      const community = await prisma.community.findUnique({
        where: { id: input.communityId },
        select: { id: true, status: true, createdById: true },
      });
      if (!community || !(await canViewCommunity(community, ctx.user))) return [];

      const listings = await prisma.listing.findMany({
        where: {
          communityId: input.communityId,
          deletedAt: null,
          ...(input.bounds && {
            location: {
              lat: { lte: input.bounds.north, gte: input.bounds.south },
              lng: { lte: input.bounds.east, gte: input.bounds.west },
            },
          }),
        },
        include: { location: { include: { externalLinks: true } } },
      });
      return listings.map((l) => ({ ...serializeListing(l), location: serializeLocation(l.location) }));
    }),

  // Tags an existing Location into another Community (as opposed to
  // location.create, which also creates the Location if it's new).
  addToCommunity: protectedProcedure
    .input(z.object({ locationId: z.string(), communityId: z.string() }))
    .output(listingSchema)
    .mutation(async ({ input, ctx }) => {
      const location = await prisma.location.findUnique({ where: { id: input.locationId } });
      if (!location) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Location not found" });
      }
      const listing = await prisma.listing.create({
        data: { locationId: input.locationId, communityId: input.communityId, createdById: ctx.user.id },
      });
      return serializeListing(listing);
    }),

  // Per-Listing description (not per-Location - see Listing's own doc
  // comment in schema.prisma): the same place can read differently per
  // Community. Restricted to this specific Listing's own createdById -
  // simpler and more directly correct than location.update's "any listing
  // for this location" rule, since this edits one Listing's own field,
  // not the shared Location.
  updateDescription: protectedProcedure
    .input(z.object({ listingId: z.string(), description: z.string().nullable() }))
    .output(listingSchema)
    .mutation(async ({ input, ctx }) => {
      const listing = await prisma.listing.findUnique({ where: { id: input.listingId } });
      if (!listing) throw new TRPCError({ code: "NOT_FOUND" });
      if (listing.createdById !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const updated = await prisma.listing.update({
        where: { id: input.listingId },
        data: { description: input.description },
      });
      return serializeListing(updated);
    }),

  // After-the-fact moderation (Q3): any Moderator of the Listing's
  // Community can remove it - or, separately, the Listing's own submitter
  // can remove their own submission. The Location itself is untouched. A
  // soft delete (deletedAt tombstone, not an actual row delete) so Votes/
  // Comments/history survive - normal reads filter deletedAt: null instead.
  remove: protectedProcedure
    .input(z.object({ listingId: z.string() }))
    .output(z.void())
    .mutation(async ({ input, ctx }) => {
      const listing = await prisma.listing.findUnique({ where: { id: input.listingId } });
      if (!listing) throw new TRPCError({ code: "NOT_FOUND" });
      if (listing.createdById !== ctx.user.id) {
        const isModerator = await prisma.moderator.findUnique({
          where: { userId_communityId: { userId: ctx.user.id, communityId: listing.communityId } },
        });
        if (!isModerator) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of this community" });
        }
      }
      await prisma.listing.update({ where: { id: input.listingId }, data: { deletedAt: new Date() } });
    }),
});
