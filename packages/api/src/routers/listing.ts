import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { listingSchema, listingWithLocationSchema, mapBoundsSchema } from "../schemas.js";
import type { Listing, ListingWithLocation } from "../schemas.js";
import { store } from "../store.js";

function withLocation(listing: Listing): ListingWithLocation {
  const location = store.locations.get(listing.locationId);
  if (!location) throw new Error(`Listing ${listing.id} has no matching Location`);
  return { ...listing, location };
}

function inBounds(lat: number, lng: number, bounds: { north: number; south: number; east: number; west: number }) {
  return lat <= bounds.north && lat >= bounds.south && lng <= bounds.east && lng >= bounds.west;
}

export const listingRouter = router({
  // Map-viewport query: all Listings for one Community, optionally
  // restricted to the visible bounding box (Q16: plain lat/lng, no PostGIS).
  listByCommunity: publicProcedure
    .input(z.object({ communityId: z.string(), bounds: mapBoundsSchema.optional() }))
    .output(z.array(listingWithLocationSchema))
    .query(({ input }) => {
      return [...store.listings.values()]
        .filter((l) => l.communityId === input.communityId)
        .map(withLocation)
        .filter((l) => !input.bounds || inBounds(l.location.lat, l.location.lng, input.bounds));
    }),

  // Tags an existing Location into another Community (as opposed to
  // location.create, which also creates the Location if it's new).
  addToCommunity: protectedProcedure
    .input(z.object({ locationId: z.string(), communityId: z.string() }))
    .output(listingSchema)
    .mutation(({ input, ctx }) => {
      if (!store.locations.has(input.locationId)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Location not found" });
      }
      const listing: Listing = {
        id: `listing_${crypto.randomUUID()}`,
        locationId: input.locationId,
        communityId: input.communityId,
        createdById: ctx.user.id,
        score: 0,
        createdAt: new Date().toISOString(),
      };
      store.listings.set(listing.id, listing);
      return listing;
    }),

  // After-the-fact moderation (Q3): any Moderator of the Listing's
  // Community can remove it. The Location itself is untouched.
  remove: protectedProcedure
    .input(z.object({ listingId: z.string() }))
    .output(z.void())
    .mutation(({ input, ctx }) => {
      const listing = store.listings.get(input.listingId);
      if (!listing) throw new TRPCError({ code: "NOT_FOUND" });
      const mods = store.moderators.get(listing.communityId);
      if (!mods?.has(ctx.user.id)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of this community" });
      }
      store.listings.delete(input.listingId);
    }),
});
