-- T-811: hosts' inquiries to vendors, and the booking a vendor adds from one

-- CreateEnum
CREATE TYPE "vendor_inquiry_status" AS ENUM ('NEW', 'REPLIED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "vendor_inquiries" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "eventId" TEXT,
    "fromUserId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "eventDate" DATE,
    "venue" TEXT,
    "guests" INTEGER,
    "message" TEXT NOT NULL,
    "status" "vendor_inquiry_status" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_inquiries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vendor_inquiries_guests_check" CHECK ("guests" IS NULL OR "guests" > 0)
);

-- AlterTable
ALTER TABLE "vendor_bookings" ADD COLUMN "inquiryId" TEXT;

-- CreateIndex
CREATE INDEX "vendor_inquiries_vendorId_status_idx" ON "vendor_inquiries"("vendorId", "status");

-- CreateIndex
CREATE INDEX "vendor_inquiries_eventId_idx" ON "vendor_inquiries"("eventId");

-- CreateIndex
CREATE INDEX "vendor_inquiries_fromUserId_idx" ON "vendor_inquiries"("fromUserId");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_bookings_inquiryId_key" ON "vendor_bookings"("inquiryId");

-- AddForeignKey
ALTER TABLE "vendor_inquiries" ADD CONSTRAINT "vendor_inquiries_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_inquiries" ADD CONSTRAINT "vendor_inquiries_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_inquiries" ADD CONSTRAINT "vendor_inquiries_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "vendor_inquiries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
