import { z } from "zod";
import { publicProcedure, router } from "../trpc.js";
import { communitySchema, listingWithLocationSchema } from "../schemas.js";
import type { Community } from "../schemas.js";
import { listingsForCommunity, store } from "../store.js";

// Q5: lightweight heuristic parsing, not an LLM call. "or" => union;
// "with"/"and" (or no connector at all, a single term) => intersection.
// The LLM-based upgrade is a deferred future feature (see GLOSSARY.md).
function splitQuery(query: string): { op: "union" | "intersection"; fragments: string[] } {
  const orParts = query.split(/\bor\b/i).map((s) => s.trim()).filter(Boolean);
  if (orParts.length > 1) {
    return { op: "union", fragments: orParts };
  }
  const andParts = query.split(/\bwith\b|\band\b/i).map((s) => s.trim()).filter(Boolean);
  return { op: "intersection", fragments: andParts.length > 0 ? andParts : [query.trim()] };
}

function matchCommunity(fragment: string): Community | undefined {
  const q = fragment.toLowerCase();
  return [...store.communities.values()].find(
    (c) => c.name.toLowerCase() === q || c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()),
  );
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
    .query(({ input }) => {
      const { op, fragments } = splitQuery(input.query);
      const communities = fragments
        .map(matchCommunity)
        .filter((c): c is Community => c !== undefined);

      if (communities.length === 0) {
        return { op, communities: [], listings: [] };
      }

      const listingsByLocation = new Map<string, { listing: ReturnType<typeof listingsForCommunity>[number]; communityIds: Set<string> }>();
      for (const community of communities) {
        for (const listing of listingsForCommunity(community.id)) {
          const existing = listingsByLocation.get(listing.locationId);
          if (existing) {
            existing.communityIds.add(community.id);
          } else {
            listingsByLocation.set(listing.locationId, { listing, communityIds: new Set([community.id]) });
          }
        }
      }

      const requiredMatches = op === "intersection" ? communities.length : 1;
      const results = [...listingsByLocation.values()]
        .filter((entry) => entry.communityIds.size >= requiredMatches)
        .map((entry) => {
          const location = store.locations.get(entry.listing.locationId);
          if (!location) throw new Error(`Listing ${entry.listing.id} has no matching Location`);
          return { ...entry.listing, location };
        });

      return { op, communities, listings: results };
    }),
});
