import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../trpc.js";
import { communitySchema, communityStatusSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeCommunity } from "../serialize.js";
import { canViewCommunity, communityVisibilityWhere } from "../communityAccess.js";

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
    prisma.listing.findMany({ where: { communityId: a, deletedAt: null }, select: { locationId: true } }),
    prisma.listing.findMany({ where: { communityId: b, deletedAt: null }, select: { locationId: true } }),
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
    .query(async ({ input, ctx }) => {
      const q = input.query.trim();
      const communities = await prisma.community.findMany({
        where: {
          AND: [q ? { name: { contains: q, mode: "insensitive" } } : {}, communityVisibilityWhere(ctx.user)],
        },
      });
      return communities.map(serializeCommunity);
    }),

  bySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .output(communitySchema.nullable())
    .query(async ({ input, ctx }) => {
      const community = await prisma.community.findUnique({ where: { slug: input.slug } });
      if (!community || !(await canViewCommunity(community, ctx.user))) return null;
      return serializeCommunity(community);
    }),

  related: publicProcedure
    .input(z.object({ communityId: z.string() }))
    .output(z.array(communitySchema))
    .query(async ({ input, ctx }) => {
      const others = await prisma.community.findMany({
        where: { AND: [{ id: { not: input.communityId } }, communityVisibilityWhere(ctx.user)] },
      });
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
          createdById: ctx.user.id,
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

  // Bulk version of isModerator above - every community the caller
  // moderates, in one call, for sorting "Add to communities" pill lists
  // (ListingDetail.tsx) by moderated-first rather than checking one
  // community at a time.
  myModeratedIds: protectedProcedure
    .output(z.array(z.string()))
    .query(async ({ ctx }) => {
      const mods = await prisma.moderator.findMany({ where: { userId: ctx.user.id } });
      return mods.map((m) => m.communityId);
    }),

  // Folds "from" into "to": every Listing moves over (merging with any
  // existing Listing for the same Location so Votes/Comments don't end up
  // split across duplicates), then "from" itself is deleted. Authorization
  // only requires moderating one side, since a moderator of either
  // community has a legitimate interest in cleaning up a duplicate.
  merge: protectedProcedure
    .input(z.object({ fromCommunityId: z.string(), toCommunityId: z.string() }))
    .output(communitySchema)
    .mutation(async ({ input, ctx }) => {
      if (input.fromCommunityId === input.toCommunityId) {
        throw new Error("Cannot merge a community into itself");
      }

      const [modOfFrom, modOfTo] = await Promise.all([
        prisma.moderator.findUnique({
          where: { userId_communityId: { userId: ctx.user.id, communityId: input.fromCommunityId } },
        }),
        prisma.moderator.findUnique({
          where: { userId_communityId: { userId: ctx.user.id, communityId: input.toCommunityId } },
        }),
      ]);
      if (!modOfFrom && !modOfTo) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Not a moderator of either community" });
      }

      const community = await prisma.$transaction(async (tx) => {
        const fromListings = await tx.listing.findMany({ where: { communityId: input.fromCommunityId } });

        for (const fromListing of fromListings) {
          const toListing = await tx.listing.findUnique({
            where: { locationId_communityId: { locationId: fromListing.locationId, communityId: input.toCommunityId } },
          });

          if (!toListing) {
            // No clash - just move the Listing over, id/score/votes/comments untouched.
            await tx.listing.update({ where: { id: fromListing.id }, data: { communityId: input.toCommunityId } });
            continue;
          }

          // Same Location listed in both communities - merge onto `toListing`.
          await tx.comment.updateMany({ where: { listingId: fromListing.id }, data: { listingId: toListing.id } });

          const toVoters = new Set(
            (await tx.vote.findMany({ where: { listingId: toListing.id }, select: { userId: true } })).map(
              (v) => v.userId,
            ),
          );
          await tx.vote.updateMany({
            where: { listingId: fromListing.id, userId: { notIn: [...toVoters] } },
            data: { listingId: toListing.id },
          });
          await tx.vote.deleteMany({ where: { listingId: fromListing.id, userId: { in: [...toVoters] } } });

          const mergedVotes = await tx.vote.findMany({ where: { listingId: toListing.id } });
          const score = mergedVotes.reduce((sum, v) => sum + v.value, 0);
          await tx.listing.update({ where: { id: toListing.id }, data: { score } });

          await tx.listing.delete({ where: { id: fromListing.id } });
        }

        // Only safe once every "from" Listing has been migrated or merged
        // away - deleting any earlier would cascade-delete whatever
        // Listings hadn't been moved yet (silent data loss).
        await tx.community.delete({ where: { id: input.fromCommunityId } });

        // v1 simplification: the "from" community's old slug just 404s
        // after this - no redirect mechanism, no schema field to track it.
        return tx.community.findUniqueOrThrow({ where: { id: input.toCommunityId } });
      });

      return serializeCommunity(community);
    }),

  // Catches likely duplicate communities by NAME before any Listings exist
  // to compare them by (unlike `related` above, which is Jaccard
  // similarity over shared Listings and useless for a brand-new,
  // listing-less community). Dice's coefficient over character bigrams.
  suggestSimilar: publicProcedure
    .input(z.object({ name: z.string() }))
    .output(z.array(communitySchema))
    .query(async ({ input, ctx }) => {
      const name = input.name.trim();
      if (!name) return [];

      // Same visibility rule as search/related/bySlug (communityAccess.ts) -
      // without this, an anonymous caller could learn a PENDING/REJECTED
      // community's name/slug/description just by typing something close
      // to it, defeating the point of hiding it elsewhere.
      const communities = await prisma.community.findMany({ where: communityVisibilityWhere(ctx.user) });
      // Hand-tuned starting point, not a precise boundary: plain
      // character-bigram Dice is good at catching typos/near-misspellings
      // ("Mini Golf" / "Mimi Golf") but is too diffuse to catch two names
      // that share one real word out of several ("Pool Tables" /
      // "Shooting Pool" scores well under this on bigrams alone, since
      // "Shooting" contributes a lot of non-overlapping bigram mass) - so
      // a shared significant word is its own, separate inclusion
      // criterion below, not folded into the threshold.
      const threshold = 0.35;

      return communities
        .filter((c) => c.name.toLowerCase() !== name.toLowerCase())
        .map((c) => ({ community: c, score: diceCoefficient(name, c.name) }))
        .filter((r) => r.score > threshold || sharesSignificantWord(name, r.community.name))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map((r) => serializeCommunity(r.community));
    }),

  // Admin review queue (docs/design/MODERATION_AND_ADMIN.md) - every
  // Community awaiting approval, regardless of who created it.
  listPending: adminProcedure.output(z.array(communitySchema)).query(async () => {
    const communities = await prisma.community.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" } });
    return communities.map(serializeCommunity);
  }),

  setStatus: adminProcedure
    .input(z.object({ communityId: z.string(), status: communityStatusSchema }))
    .output(communitySchema)
    .mutation(async ({ input }) => {
      const community = await prisma.community.update({
        where: { id: input.communityId },
        data: { status: input.status },
      });
      return serializeCommunity(community);
    }),
});

function bigrams(s: string): string[] {
  const lower = s.toLowerCase();
  const grams: string[] = [];
  for (let i = 0; i < lower.length - 1; i++) {
    grams.push(lower.slice(i, i + 2));
  }
  return grams;
}

// Whole-word overlap, ignoring short filler words ("a", "the", ...) that
// would otherwise match almost anything - "Pool" in "Pool Tables" vs
// "Shooting Pool" is exactly the kind of match this is for.
function significantWords(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4),
  );
}

function sharesSignificantWord(a: string, b: string): boolean {
  const wordsB = significantWords(b);
  for (const word of significantWords(a)) {
    if (wordsB.has(word)) return true;
  }
  return false;
}

// Dice's coefficient: 2 * |shared bigrams| / (|bigrams(a)| + |bigrams(b)|).
function diceCoefficient(a: string, b: string): number {
  const bigramsA = bigrams(a);
  const bigramsB = bigrams(b);
  if (bigramsA.length === 0 || bigramsB.length === 0) return 0;

  const poolB = [...bigramsB];
  let matches = 0;
  for (const gram of bigramsA) {
    const index = poolB.indexOf(gram);
    if (index !== -1) {
      matches++;
      poolB.splice(index, 1);
    }
  }
  return (2 * matches) / (bigramsA.length + bigramsB.length);
}
