import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { communitySchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeCommunity } from "../serialize.js";

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// Related-ness is Jaccard similarity on shared Locations across each
// Community's Listings (ADR note: computed, not moderator-curated; see
// GLOSSARY.md RelatedCommunity). Real implementation recomputes this in a
// periodic batch job - this is a live equivalent for dev purposes.
async function relatedness(a: string, b: string): Promise<number> {
  const [listingsA, listingsB] = await Promise.all([
    prisma.listing.findMany({ where: { communityId: a }, select: { locationId: true } }),
    prisma.listing.findMany({ where: { communityId: b }, select: { locationId: true } }),
  ]);
  const setA = new Set(listingsA.map((l) => l.locationId));
  const setB = new Set(listingsB.map((l) => l.locationId));
  const intersectionSize = [...setA].filter((id) => setB.has(id)).length;
  const unionSize = new Set([...setA, ...setB]).size;
  return unionSize === 0 ? 0 : intersectionSize / unionSize;
}

export const communityRouter = router({
  search: publicProcedure
    .input(z.object({ query: z.string() }))
    .output(z.array(communitySchema))
    .query(async ({ input }) => {
      const q = input.query.trim();
      const communities = await prisma.community.findMany(
        q ? { where: { name: { contains: q, mode: "insensitive" } } } : undefined,
      );
      return communities.map(serializeCommunity);
    }),

  bySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .output(communitySchema.nullable())
    .query(async ({ input }) => {
      const community = await prisma.community.findUnique({ where: { slug: input.slug } });
      return community ? serializeCommunity(community) : null;
    }),

  related: publicProcedure
    .input(z.object({ communityId: z.string() }))
    .output(z.array(communitySchema))
    .query(async ({ input }) => {
      const others = await prisma.community.findMany({ where: { id: { not: input.communityId } } });
      const scored = await Promise.all(
        others.map(async (c) => ({ community: c, score: await relatedness(input.communityId, c.id) })),
      );
      return scored
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((r) => serializeCommunity(r.community));
    }),

  // Open creation (ADR: after-the-fact moderation, no approval queue).
  // Creator is auto-promoted to moderator.
  create: protectedProcedure
    .input(z.object({ name: z.string().min(1), description: z.string().nullable() }))
    .output(communitySchema)
    .mutation(async ({ input, ctx }) => {
      const slug = slugify(input.name);
      const existing = await prisma.community.findUnique({ where: { slug } });
      if (existing) {
        throw new Error(`Community "${input.name}" already exists`);
      }
      const community = await prisma.community.create({
        data: {
          slug,
          name: input.name,
          description: input.description,
          moderators: { create: { userId: ctx.user.id } },
        },
      });
      return serializeCommunity(community);
    }),
});
