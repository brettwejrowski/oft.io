import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { locationSchema, listingSchema, locationDetailSchema } from "../schemas.js";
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
        // Optional per-Listing description, set at creation time (same
        // text applied to every brand-new Listing this call creates) -
        // editable afterward per-community via listing.updateDescription.
        description: z.string().nullable().optional(),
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
          if (existing) {
            if (!existing.deletedAt) return existing;

            // The unique (location, community) key is occupied by a
            // tombstoned Listing (see listing.remove's soft delete) -
            // silently returning it would report success while the
            // "listing" stays invisible on every read path forever.
            // Reactivate it instead. Its old Votes/Comments were never
            // deleted, so recompute score as the real sum of all
            // surviving Votes rather than resetting to a bare 1 - and
            // upsert (not create) this caller's own Vote in case they'd
            // already voted on it before it was deleted.
            await prisma.vote.upsert({
              where: { listingId_userId: { listingId: existing.id, userId: ctx.user.id } },
              create: { listingId: existing.id, userId: ctx.user.id, value: 1 },
              update: { value: 1 },
            });
            const agg = await prisma.vote.aggregate({ where: { listingId: existing.id }, _sum: { value: true } });
            return prisma.listing.update({
              where: { id: existing.id },
              data: { deletedAt: null, createdById: ctx.user.id, score: agg._sum.value ?? 0 },
            });
          }

          const listing = await prisma.listing.create({
            data: { locationId: location.id, communityId, createdById: ctx.user.id, score: 1, description: input.description ?? null },
          });
          await prisma.vote.create({ data: { listingId: listing.id, userId: ctx.user.id, value: 1 } });
          return listing;
        }),
      );

      return { location: serializeLocation(location), listings: listings.map(serializeListing) };
    }),

  // Editing a Location's name/address after submission (not available to
  // moderators - see ListingDetail.tsx) - restricted to a "submitter": the
  // caller must be the createdById of at least one Listing pointing at this
  // Location, since Location itself has no owner field (it can be listed
  // into multiple Communities by different users, each as its own Listing).
  update: protectedProcedure
    .input(z.object({ locationId: z.string(), name: z.string(), address: z.string().nullable() }))
    .output(locationSchema)
    .mutation(async ({ input, ctx }) => {
      const location = await prisma.location.findUnique({ where: { id: input.locationId } });
      if (!location) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Location not found" });
      }
      const ownListing = await prisma.listing.findFirst({
        where: { locationId: input.locationId, createdById: ctx.user.id },
      });
      if (!ownListing) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Not the submitter of this location" });
      }
      const updated = await prisma.location.update({
        where: { id: input.locationId },
        data: { name: input.name, address: input.address },
        include: { externalLinks: true },
      });
      return serializeLocation(updated);
    }),

  // The standalone location page's query (app/location/[locationId].tsx) -
  // the Location's own fields plus a per-community breakdown of its live
  // Listings (deletedAt: null, same filter as location.communityIds/
  // listing.listByCommunity below), each carrying its Community's own
  // name/slug so the page can link to it without a second round-trip.
  detail: publicProcedure
    .input(z.object({ locationId: z.string() }))
    .output(locationDetailSchema)
    .query(async ({ input }) => {
      const location = await prisma.location.findUnique({
        where: { id: input.locationId },
        include: { externalLinks: true },
      });
      if (!location) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Location not found" });
      }
      const listings = await prisma.listing.findMany({
        where: { locationId: input.locationId, deletedAt: null },
        include: { community: true },
      });
      return {
        ...serializeLocation(location),
        listings: listings.map((l) => ({
          id: l.id,
          communityId: l.communityId,
          communityName: l.community.name,
          communitySlug: l.community.slug,
          score: l.score,
          description: l.description,
          createdById: l.createdById,
        })),
      };
    }),

  // Which communities this Location already has a live Listing in - drives
  // ListingDetail.tsx's "Add to communities" popover (a pill shows
  // selected/disabled when its community id is in this list). Filters
  // deletedAt: null so a soft-deleted Listing (listing.remove) doesn't
  // make its community look like it still has this place.
  communityIds: publicProcedure
    .input(z.object({ locationId: z.string() }))
    .output(z.array(z.string()))
    .query(async ({ input }) => {
      const listings = await prisma.listing.findMany({
        where: { locationId: input.locationId, deletedAt: null },
        select: { communityId: true },
      });
      return listings.map((l) => l.communityId);
    }),
});
