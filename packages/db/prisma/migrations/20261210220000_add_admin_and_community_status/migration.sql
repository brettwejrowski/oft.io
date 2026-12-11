-- CreateEnum
CREATE TYPE "CommunityStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "email" TEXT;

-- AlterTable
ALTER TABLE "communities" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "status" "CommunityStatus" NOT NULL DEFAULT 'PENDING';

-- AddForeignKey
ALTER TABLE "communities" ADD CONSTRAINT "communities_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Grandfather in every community that existed before this migration as
-- already-approved (user-confirmed decision) - only communities created
-- from this point forward should actually start PENDING. Every row in
-- this table at the moment this migration runs predates the feature, by
-- definition, so an unconditional UPDATE here is exactly "pre-existing."
UPDATE "communities" SET "status" = 'APPROVED';

