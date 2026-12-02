import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { locationSchema } from "../schemas.js";
import { listingSchema } from "../schemas.js";
import { locationByPlaceId, store } from "../store.js";

const placeSuggestionSchema = z.object({
  placeId: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
});

export const locationRouter = router({
  // ADR-0002: backed by Google Places Autocomplete in the real
  // implementation; the returned placeId is the dedup key used by
  // create() below. Stubbed here against seeded Locations so the shape
  // (and the dedup contract) is correct before the real integration lands.
  search: publicProcedure
    .input(z.object({ query: z.string(), lat: z.number().optional(), lng: z.number().optional() }))
    .output(z.array(placeSuggestionSchema))
    .query(({ input }) => {
      const q = input.query.trim().toLowerCase();
      if (!q) return [];
      return [...store.locations.values()]
        .filter((l) => l.name.toLowerCase().includes(q))
        .map((l) => ({ placeId: l.placeId, name: l.name, address: l.address, lat: l.lat, lng: l.lng }));
    }),

  // "Save this spot": dedupes on placeId (Q8/ADR-0001). If the place
  // already exists, this just tags it into the given Communities instead
  // of creating a duplicate Location.
  create: protectedProcedure
    .input(
      z.object({
        placeId: z.string(),
        name: z.string(),
        address: z.string().nullable(),
        lat: z.number(),
        lng: z.number(),
        communityIds: z.array(z.string()).min(1),
      }),
    )
    .output(z.object({ location: locationSchema, listings: z.array(listingSchema) }))
    .mutation(({ input, ctx }) => {
      let location = locationByPlaceId(input.placeId);
      if (!location) {
        location = {
          id: `location_${crypto.randomUUID()}`,
          placeId: input.placeId,
          name: input.name,
          address: input.address,
          lat: input.lat,
          lng: input.lng,
          externalLinks: [],
          createdAt: new Date().toISOString(),
        };
        store.locations.set(location.id, location);
      }

      const listings = input.communityIds.map((communityId) => {
        const listing = {
          id: `listing_${crypto.randomUUID()}`,
          locationId: location!.id,
          communityId,
          createdById: ctx.user.id,
          score: 0,
          createdAt: new Date().toISOString(),
        };
        store.listings.set(listing.id, listing);
        return listing;
      });

      return { location, listings };
    }),
});
