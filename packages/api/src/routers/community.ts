import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../trpc.js";
import { communitySchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeCommunity } from "../serialize.js";

// Same inline check as listing.ts's remove - no shared helper yet since
// this is the only other place it's needed.
async function requireModerator(userId: string, communityId: string) {
  const isModerator = await prisma.moderator.findUnique({
    where: { userId_communityId: { userId, communityId } },
  });
  if (!isModerator) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of this community" });
  }
}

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

  // Renames a Community - any Moderator, not creator-only (same "Moderator"
  // role as everything else; see GLOSSARY.md). The slug stays put on
  // purpose: changing it would break every existing link/bookmark to this
  // community, and nothing about renaming requires a new URL.
  update: protectedProcedure
    .input(z.object({ communityId: z.string(), name: z.string().min(1) }))
    .output(communitySchema)
    .mutation(async ({ input, ctx }) => {
      await requireModerator(ctx.user.id, input.communityId);
      const community = await prisma.community.update({
        where: { id: input.communityId },
        data: { name: input.name },
      });
      return serializeCommunity(community);
    }),

  // Lets the frontend decide whether to show moderator-only UI (rename,
  // the review panel) without speculatively fetching moderator-only data
  // just to see if it 403s.
  isModerator: protectedProcedure
    .input(z.object({ communityId: z.string() }))
    .output(z.boolean())
    .query(async ({ input, ctx }) => {
      const mod = await prisma.moderator.findUnique({
        where: { userId_communityId: { userId: ctx.user.id, communityId: input.communityId } },
      });
      return mod !== null;
    }),
});
