-- T-702: the operator audit trail
-- CreateEnum
CREATE TYPE "OperatorTargetType" AS ENUM ('USER', 'VENDOR', 'PLACEMENT', 'REVIEW', 'REPORT', 'STAFF');

-- CreateTable
CREATE TABLE "operator_actions" (
    "id" TEXT NOT NULL,
    "operatorId" TEXT,
    "role" TEXT NOT NULL,
    "targetType" "OperatorTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operator_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "operator_actions_targetType_targetId_idx" ON "operator_actions"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "operator_actions_operatorId_createdAt_idx" ON "operator_actions"("operatorId", "createdAt");

-- AddForeignKey
ALTER TABLE "operator_actions" ADD CONSTRAINT "operator_actions_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

