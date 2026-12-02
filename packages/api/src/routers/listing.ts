import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { listingSchema, listingWithLocationSchema, mapBoundsSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeListing, serializeLocation } from "../serialize.js";

export const listingRouter = router({
  // Map-viewport query: all Listings for one Community, optionally
  // restricted to the visible bounding box (Q16: plain lat/lng, no PostGIS).
  listByCommunity: publicProcedure
    .input(z.object({ communityId: z.string(), bounds: mapBoundsSchema.optional() }))
    .output(z.array(listingWithLocationSchema))
    .query(async ({ input }) => {
      const listings = await prisma.listing.findMany({
        where: {
          communityId: input.communityId,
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

  // After-the-fact moderation (Q3): any Moderator of the Listing's
  // Community can remove it. The Location itself is untouched.
  remove: protectedProcedure
    .input(z.object({ listingId: z.string() }))
    .output(z.void())
    .mutation(async ({ input, ctx }) => {
      const listing = await prisma.listing.findUnique({ where: { id: input.listingId } });
      if (!listing) throw new TRPCError({ code: "NOT_FOUND" });
      const isModerator = await prisma.moderator.findUnique({
        where: { userId_communityId: { userId: ctx.user.id, communityId: listing.communityId } },
      });
      if (!isModerator) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of this community" });
      }
      await prisma.listing.delete({ where: { id: input.listingId } });
    }),
});
