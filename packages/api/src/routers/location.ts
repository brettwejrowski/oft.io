import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { locationSchema, listingSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeLocation, serializeListing } from "../serialize.js";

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
  // create() below. Stubbed here against persisted Locations so the
  // shape (and the dedup contract) is correct before the real
  // integration lands.
  search: publicProcedure
    .input(z.object({ query: z.string(), lat: z.number().optional(), lng: z.number().optional() }))
    .output(z.array(placeSuggestionSchema))
    .query(async ({ input }) => {
      const q = input.query.trim();
      if (!q) return [];
      const locations = await prisma.location.findMany({
        where: { name: { contains: q, mode: "insensitive" } },
      });
      return locations.map((l) => ({ placeId: l.placeId, name: l.name, address: l.address, lat: l.lat, lng: l.lng }));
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
        // Captured when the place was picked straight off a Google POI
        // icon on the map - only attached on first creation of the
        // Location, same as name/address/lat/lng (a dedup hit against an
        // existing placeId doesn't touch its existing links).
        googleMapsUrl: z.string().url().optional(),
        communityIds: z.array(z.string()).min(1),
      }),
    )
    .output(z.object({ location: locationSchema, listings: z.array(listingSchema) }))
    .mutation(async ({ input, ctx }) => {
      const location = await prisma.location.upsert({
        where: { placeId: input.placeId },
        update: {},
        create: {
          placeId: input.placeId,
          name: input.name,
          address: input.address,
          lat: input.lat,
          lng: input.lng,
          externalLinks: input.googleMapsUrl ? { create: [{ label: "Google Maps", url: input.googleMapsUrl }] } : undefined,
        },
        include: { externalLinks: true },
      });

      // Submitting is an explicit upvote (GLOSSARY.md, Vote): a brand-new
      // Listing starts at score 1 with a real Vote row backing it, not a
      // bare `score: 0` that only looks voted-on. Checked explicitly
      // (rather than branching on upsert's own create/update) so a dedup
      // hit against an already-existing Listing - this same place already
      // in that Community - doesn't also cast a second vote for it.
      const listings = await Promise.all(
        input.communityIds.map(async (communityId) => {
          const existing = await prisma.listing.findUnique({
            where: { locationId_communityId: { locationId: location.id, communityId } },
          });
          if (existing) return existing;

          const listing = await prisma.listing.create({
            data: { locationId: location.id, communityId, createdById: ctx.user.id, score: 1 },
          });
          await prisma.vote.create({ data: { listingId: listing.id, userId: ctx.user.id, value: 1 } });
          return listing;
        }),
      );

      return { location: serializeLocation(location), listings: listings.map(serializeListing) };
    }),
});
