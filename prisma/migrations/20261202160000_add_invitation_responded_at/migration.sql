-- AlterTable
ALTER TABLE "invitations" ADD COLUMN "respondedAt" TIMESTAMP(3);

-- Backfill: the best estimate of when an existing reply came in
UPDATE "invitations" SET "respondedAt" = "updatedAt" WHERE "status" <> 'PENDING';
