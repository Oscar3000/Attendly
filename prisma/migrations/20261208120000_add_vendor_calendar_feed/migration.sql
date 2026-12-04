-- AlterTable
ALTER TABLE "vendor_profiles" ADD COLUMN     "calendarFeedCreatedAt" TIMESTAMP(3),
ADD COLUMN     "calendarTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "vendor_profiles_calendarTokenHash_key" ON "vendor_profiles"("calendarTokenHash");
