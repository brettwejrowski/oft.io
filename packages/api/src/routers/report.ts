import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminProcedure, protectedProcedure, router } from "../trpc.js";
import { reportTargetTypeSchema, reportReasonSchema, reportWithContextSchema } from "../schemas.js";
import { prisma } from "../store.js";
import { serializeUser } from "../serialize.js";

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

  // Admin review queue (docs/design/MODERATION_AND_ADMIN.md) - targetId
  // isn't a FK (see schema.prisma's Report comment), so target names are
  // resolved separately, batched by targetType rather than one query per
  // report.
  listOpen: adminProcedure.output(z.array(reportWithContextSchema)).query(async () => {
    const reports = await prisma.report.findMany({
      where: { status: "OPEN" },
      include: { reporter: true },
      orderBy: { createdAt: "desc" },
    });

    const locationIds = reports.filter((r) => r.targetType === "LOCATION").map((r) => r.targetId);
    const communityIds = reports.filter((r) => r.targetType === "COMMUNITY").map((r) => r.targetId);
    const [locations, communities] = await Promise.all([
      locationIds.length
        ? prisma.location.findMany({ where: { id: { in: locationIds } }, select: { id: true, name: true } })
        : [],
      communityIds.length
        ? prisma.community.findMany({ where: { id: { in: communityIds } }, select: { id: true, name: true } })
        : [],
    ]);
    const locationNames = new Map(locations.map((l) => [l.id, l.name]));
    const communityNames = new Map(communities.map((c) => [c.id, c.name]));

    return reports.map((r) => ({
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      targetName: (r.targetType === "LOCATION" ? locationNames.get(r.targetId) : communityNames.get(r.targetId)) ?? null,
      reason: r.reason,
      details: r.details,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      reporter: serializeUser(r.reporter),
    }));
  }),

  resolve: adminProcedure
    .input(z.object({ reportId: z.string() }))
    .output(z.void())
    .mutation(async ({ input }) => {
      const report = await prisma.report.findUnique({ where: { id: input.reportId } });
      if (!report) throw new TRPCError({ code: "NOT_FOUND" });
      await prisma.report.update({ where: { id: input.reportId }, data: { status: "RESOLVED" } });
    }),
});
