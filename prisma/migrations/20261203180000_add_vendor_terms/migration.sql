-- The terms a vendor accepted when registering (T-803). The table is empty before T-803 ships, so no default is needed
-- AlterTable
ALTER TABLE "vendor_profiles" ADD COLUMN     "termsAcceptedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "termsVersion" TEXT NOT NULL;

