-- T-813: why an operator suspended a vendor's listing, shown to the vendor while it lasts
ALTER TABLE "vendor_profiles" ADD COLUMN "suspensionReason" TEXT;
