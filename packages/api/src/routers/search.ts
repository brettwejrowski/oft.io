import { z } from "zod";
import { publicProcedure, router } from "../trpc.js";
import { communitySchema, listingWithLocationSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeCommunity, serializeListing, serializeLocation } from "../serialize.js";
import { communityVisibilityWhere } from "../communityAccess.js";

// Q5: lightweight heuristic parsing, not an LLM call. "or" => union;
// "with"/"and"/"at" (or no connector at all, a single term) => intersection.
// "at" matters because the natural phrasing often runs the other direction
// from "with" - "Smash Burgers at Dive Bars" reads fine, "Smash Burgers
// with Dive Bars" doesn't - but it's the same intersection either way.
// The LLM-based upgrade is a deferred future feature (see GLOSSARY.md).
function splitQuery(query: string): { op: "union" | "intersection"; fragments: string[] } {
  const orParts = query.split(/\bor\b/i).map((s) => s.trim()).filter(Boolean);
  if (orParts.length > 1) {
    return { op: "union", fragments: orParts };
  }
  const andParts = query.split(/\bwith\b|\band\b|\bat\b/i).map((s) => s.trim()).filter(Boolean);
  return { op: "intersection", fragments: andParts.length > 0 ? andParts : [query.trim()] };
}

export const searchRouter = router({
  combine: publicProcedure
    .input(z.object({ query: z.string(), lat: z.number().optional(), lng: z.number().optional() }))
    .output(
      z.object({
        op: z.union([z.literal("union"), z.literal("intersection")]),
        communities: z.array(communitySchema),
        listings: z.array(listingWithLocationSchema),
      }),
    )
    .query(async ({ input, ctx }) => {
      const { op, fragments } = splitQuery(input.query);

      // Same two-directional fuzzy match as the original in-memory
      // implementation (community name contains fragment, or vice
      // versa) - a full scan is fine at v1's community-count scale.
      // Visibility-filtered so a PENDING/REJECTED community (and its
      // listings, resolved below) don't surface in site-wide search for
      // anyone but its creator/moderators/admins (see
      // docs/design/MODERATION_AND_ADMIN.md).
      const allCommunities = await prisma.community.findMany({ where: communityVisibilityWhere(ctx.user) });
      const communities = fragments
        .map((fragment) => {
          const q = fragment.toLowerCase();
          return allCommunities.find(
            (c) => c.name.toLowerCase() === q || c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()),
          );
        })
        .filter((c): c is NonNullable<typeof c> => c != null);

      if (communities.length === 0) {
        return { op, communities: [], listings: [] };
      }

      const listings = await prisma.listing.findMany({
        where: { communityId: { in: communities.map((c) => c.id) }, deletedAt: null },
        include: { location: { include: { externalLinks: true } } },
      });

      const listingsByLocation = new Map<string, { listing: (typeof listings)[number]; communityIds: Set<string> }>();
      for (const listing of listings) {
        const existing = listingsByLocation.get(listing.locationId);
        if (existing) {
          existing.communityIds.add(listing.communityId);
        } else {
          listingsByLocation.set(listing.locationId, { listing, communityIds: new Set([listing.communityId]) });
        }
      }

      const requiredMatches = op === "intersection" ? communities.length : 1;
      const results = [...listingsByLocation.values()]
        .filter((entry) => entry.communityIds.size >= requiredMatches)
        .map((entry) => ({ ...serializeListing(entry.listing), location: serializeLocation(entry.listing.location) }));

      return { op, communities: communities.map(serializeCommunity), listings: results };
    }),
});
