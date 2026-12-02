import { PrismaClient } from "@prisma/client";

// A single shared client, reused across hot-reloads in dev (tsx watch
// would otherwise open a new pool on every file save).
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();
globalForPrisma.prisma = prisma;

export * from "@prisma/client";
