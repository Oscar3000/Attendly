-- CreateTable
CREATE TABLE "vendor_reviews" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "eventVendorId" TEXT,
    "rating" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "eventDate" DATE,
    "eventType" "event_type",
    "vendorReply" TEXT,
    "vendorRepliedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "hiddenReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vendor_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    -- A reply and a hiding each come with their time
    CONSTRAINT "vendor_reviews_reply_check" CHECK (("vendorReply" IS NULL) = ("vendorRepliedAt" IS NULL)),
    CONSTRAINT "vendor_reviews_hidden_check" CHECK (("hiddenAt" IS NULL) = ("hiddenReason" IS NULL))
);

-- CreateIndex
CREATE INDEX "vendor_reviews_vendorId_createdAt_idx" ON "vendor_reviews"("vendorId", "createdAt");

-- CreateIndex
CREATE INDEX "vendor_reviews_authorUserId_createdAt_idx" ON "vendor_reviews"("authorUserId", "createdAt");

-- CreateIndex: one review per Attendly event (NULLs stay distinct: the one general review per
-- person is checked under a lock in vendorReviewRepo.create(), since a removed link sets null)
CREATE UNIQUE INDEX "vendor_reviews_vendorId_authorUserId_eventVendorId_key" ON "vendor_reviews"("vendorId", "authorUserId", "eventVendorId");

-- AddForeignKey
ALTER TABLE "vendor_reviews" ADD CONSTRAINT "vendor_reviews_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_reviews" ADD CONSTRAINT "vendor_reviews_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_reviews" ADD CONSTRAINT "vendor_reviews_eventVendorId_fkey" FOREIGN KEY ("eventVendorId") REFERENCES "event_vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
