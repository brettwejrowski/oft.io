import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { communitySchema } from "../schemas.js";
import { communityBySlug, listingsForCommunity, store } from "../store.js";

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// Related-ness is Jaccard similarity on shared Locations across each
// Community's Listings (ADR note: computed, not moderator-curated; see
// GLOSSARY.md RelatedCommunity). Real implementation recomputes this in a
// periodic batch job - this is a live equivalent for dev purposes.
function relatedness(a: string, b: string): number {
  const locationsOf = (communityId: string) =>
    new Set(listingsForCommunity(communityId).map((l) => l.locationId));
  const setA = locationsOf(a);
  const setB = locationsOf(b);
  const intersectionSize = [...setA].filter((id) => setB.has(id)).length;
  const unionSize = new Set([...setA, ...setB]).size;
  return unionSize === 0 ? 0 : intersectionSize / unionSize;
}

export const communityRouter = router({
  search: publicProcedure
    .input(z.object({ query: z.string() }))
    .output(z.array(communitySchema))
    .query(({ input }) => {
      const q = input.query.trim().toLowerCase();
      if (!q) return [...store.communities.values()];
      return [...store.communities.values()].filter((c) => c.name.toLowerCase().includes(q));
    }),

  bySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .output(communitySchema.nullable())
    .query(({ input }) => communityBySlug(input.slug) ?? null),

  related: publicProcedure
    .input(z.object({ communityId: z.string() }))
    .output(z.array(communitySchema))
    .query(({ input }) => {
      return [...store.communities.values()]
        .filter((c) => c.id !== input.communityId)
        .map((c) => ({ community: c, score: relatedness(input.communityId, c.id) }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((r) => r.community);
    }),

  // Open creation (ADR: after-the-fact moderation, no approval queue).
  // Creator is auto-promoted to moderator.
  create: protectedProcedure
    .input(z.object({ name: z.string().min(1), description: z.string().nullable() }))
    .output(communitySchema)
    .mutation(({ input, ctx }) => {
      const slug = slugify(input.name);
      if (communityBySlug(slug)) {
        throw new Error(`Community "${input.name}" already exists`);
      }
      const community = {
        id: `community_${crypto.randomUUID()}`,
        slug,
        name: input.name,
        description: input.description,
        createdAt: new Date().toISOString(),
      };
      store.communities.set(community.id, community);
      store.moderators.set(community.id, new Set([ctx.user.id]));
      return community;
    }),
});
