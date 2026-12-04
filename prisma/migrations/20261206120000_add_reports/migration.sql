-- T-707: listing reports are stored for the operator queue instead of only emailed

-- CreateEnum
CREATE TYPE "report_target_type" AS ENUM ('VENDOR');

-- CreateEnum
CREATE TYPE "report_status" AS ENUM ('NEW', 'RESOLVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "reports" (
    "id" TEXT NOT NULL,
    "reporterUserId" TEXT,
    "reporterEmail" TEXT,
    "targetType" "report_target_type" NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "status" "report_status" NOT NULL DEFAULT 'NEW',
    "resolution" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id"),
    -- A decided report says when and why; a new one has neither
    CONSTRAINT "reports_decided_check" CHECK (
        ("status" = 'NEW' AND "decidedAt" IS NULL AND "resolution" IS NULL)
        OR ("status" <> 'NEW' AND "decidedAt" IS NOT NULL AND "resolution" IS NOT NULL)
    )
);

-- CreateIndex
CREATE INDEX "reports_status_createdAt_idx" ON "reports"("status", "createdAt");

-- CreateIndex
CREATE INDEX "reports_targetType_targetId_idx" ON "reports"("targetType", "targetId");

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_decidedByUserId_fkey" FOREIGN KEY ("decidedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
