import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../trpc.js";
import { voteValueSchema } from "../schemas.js";
import { store } from "../store.js";

export const voteRouter = router({
  // One Vote per (User, Listing); value: 0 clears a previous vote.
  // `listing.score` here is a naive running sum for dev purposes only -
  // the real ranking algorithm runs on a weeks/months timescale, not a
  // live recompute on every vote (see GLOSSARY.md, Vote).
  cast: protectedProcedure
    .input(z.object({ listingId: z.string(), value: voteValueSchema }))
    .output(z.void())
    .mutation(({ input, ctx }) => {
      const listing = store.listings.get(input.listingId);
      if (!listing) throw new TRPCError({ code: "NOT_FOUND" });

      const key = `${input.listingId}:${ctx.user.id}`;
      const previous = store.votes.get(key) ?? 0;
      listing.score += input.value - previous;

      if (input.value === 0) {
        store.votes.delete(key);
      } else {
        store.votes.set(key, input.value);
      }
    }),
});
