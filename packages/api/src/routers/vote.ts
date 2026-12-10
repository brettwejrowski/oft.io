import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../trpc.js";
import { voteValueSchema } from "../schemas.js";
import { prisma } from "../store.js";

export const voteRouter = router({
  // One Vote per (User, Listing); value: 0 clears a previous vote.
  // `listing.score` here is a naive running sum for dev purposes only -
  // the real ranking algorithm runs on a weeks/months timescale, not a
  // live recompute on every vote (see GLOSSARY.md, Vote).
  cast: protectedProcedure
    .input(z.object({ listingId: z.string(), value: voteValueSchema }))
    .output(z.void())
    .mutation(async ({ input, ctx }) => {
      const listing = await prisma.listing.findUnique({ where: { id: input.listingId } });
      if (!listing || listing.deletedAt) throw new TRPCError({ code: "NOT_FOUND" });

      const existing = await prisma.vote.findUnique({
        where: { listingId_userId: { listingId: input.listingId, userId: ctx.user.id } },
      });
      const previous = existing?.value ?? 0;
      const delta = input.value - previous;

      await prisma.$transaction([
        input.value === 0
          ? prisma.vote.deleteMany({ where: { listingId: input.listingId, userId: ctx.user.id } })
          : prisma.vote.upsert({
              where: { listingId_userId: { listingId: input.listingId, userId: ctx.user.id } },
              update: { value: input.value },
              create: { listingId: input.listingId, userId: ctx.user.id, value: input.value },
            }),
        prisma.listing.update({ where: { id: input.listingId }, data: { score: { increment: delta } } }),
      ]);
    }),
});
