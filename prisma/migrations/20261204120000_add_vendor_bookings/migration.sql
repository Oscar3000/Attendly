-- T-810: vendor calendars, and the vendor's choice to show their taken days publicly

-- CreateEnum
CREATE TYPE "vendor_booking_status" AS ENUM ('INQUIRY', 'TENTATIVE', 'CONFIRMED', 'CANCELLED');

-- AlterTable
ALTER TABLE "vendor_profiles" ADD COLUMN "showAvailability" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "vendor_bookings" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "eventId" TEXT,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "venueName" TEXT,
    "status" "vendor_booking_status" NOT NULL DEFAULT 'CONFIRMED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_bookings_pkey" PRIMARY KEY ("id"),
    -- A booking ends after it starts
    CONSTRAINT "vendor_bookings_period_check" CHECK ("endsAt" > "startsAt")
);

-- CreateIndex
CREATE INDEX "vendor_bookings_vendorId_startsAt_idx" ON "vendor_bookings"("vendorId", "startsAt");

-- CreateIndex
CREATE INDEX "vendor_bookings_eventId_idx" ON "vendor_bookings"("eventId");

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_bookings" ADD CONSTRAINT "vendor_bookings_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
