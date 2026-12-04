-- T-812: vendors a host attaches to their event, each with the booking it made

-- CreateEnum
CREATE TYPE "event_vendor_status" AS ENUM ('INVITED', 'ACCEPTED', 'DECLINED');

-- CreateTable
CREATE TABLE "event_vendors" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "role" TEXT,
    "status" "event_vendor_status" NOT NULL DEFAULT 'INVITED',
    "bookingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_vendors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_vendors_bookingId_key" ON "event_vendors"("bookingId");

-- CreateIndex
CREATE INDEX "event_vendors_vendorId_idx" ON "event_vendors"("vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "event_vendors_eventId_vendorId_key" ON "event_vendors"("eventId", "vendorId");

-- AddForeignKey
ALTER TABLE "event_vendors" ADD CONSTRAINT "event_vendors_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_vendors" ADD CONSTRAINT "event_vendors_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_vendors" ADD CONSTRAINT "event_vendors_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "vendor_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
