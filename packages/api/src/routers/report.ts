import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../trpc.js";
import { reportTargetTypeSchema, reportReasonSchema } from "../schemas.js";
import { prisma } from "../store.js";

export const reportRouter = router({
  // Report submission only (see docs/design/MODERATION_AND_ADMIN.md) - the
  // admin review queue (report.listOpen/resolve) is separate, out-of-scope
  // work. OPEN reports just accumulate until that's built.
  create: protectedProcedure
    .input(
      z.object({
        targetType: reportTargetTypeSchema,
        targetId: z.string(),
        reason: reportReasonSchema,
        details: z.string().optional(),
      }),
    )
    .output(z.void())
    .mutation(async ({ input, ctx }) => {
      const target =
        input.targetType === "LOCATION"
          ? await prisma.location.findUnique({ where: { id: input.targetId } })
          : await prisma.community.findUnique({ where: { id: input.targetId } });
      if (!target) throw new TRPCError({ code: "NOT_FOUND" });

      await prisma.report.create({
        data: {
          reporterId: ctx.user.id,
          targetType: input.targetType,
          targetId: input.targetId,
          reason: input.reason,
          details: input.details,
        },
      });
    }),
});
