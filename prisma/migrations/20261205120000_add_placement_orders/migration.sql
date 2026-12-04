-- T-814a: vendors order placement months, paid by bank transfer and confirmed by an operator

-- CreateEnum
CREATE TYPE "placement_order_status" AS ENUM ('AWAITING_PAYMENT', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "placement_orders" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "category" "vendor_category" NOT NULL,
    "months" INTEGER NOT NULL,
    "startNextMonth" BOOLEAN NOT NULL DEFAULT false,
    "monthlyPrice" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "placement_order_status" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paymentRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "confirmedByUserId" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "placement_orders_pkey" PRIMARY KEY ("id"),
    -- Never in OTHER, like placements; a whole number of months at a positive price
    CONSTRAINT "placement_orders_category_check" CHECK ("category" <> 'OTHER'),
    CONSTRAINT "placement_orders_months_check" CHECK ("months" BETWEEN 1 AND 12),
    CONSTRAINT "placement_orders_amount_check" CHECK ("monthlyPrice" > 0 AND "amount" = "months" * "monthlyPrice")
);

-- AlterTable
ALTER TABLE "vendor_placements" ADD COLUMN "orderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "placement_orders_reference_key" ON "placement_orders"("reference");

-- CreateIndex
CREATE INDEX "placement_orders_status_createdAt_idx" ON "placement_orders"("status", "createdAt");

-- CreateIndex
CREATE INDEX "placement_orders_vendorId_createdAt_idx" ON "placement_orders"("vendorId", "createdAt");

-- CreateIndex
CREATE INDEX "vendor_placements_orderId_idx" ON "vendor_placements"("orderId");

-- AddForeignKey
ALTER TABLE "placement_orders" ADD CONSTRAINT "placement_orders_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_orders" ADD CONSTRAINT "placement_orders_confirmedByUserId_fkey" FOREIGN KEY ("confirmedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_placements" ADD CONSTRAINT "vendor_placements_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "placement_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
