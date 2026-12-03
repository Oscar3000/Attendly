-- T-804: a vendor can change their profile's address (slug) once; this records when they did
ALTER TABLE "vendor_profiles" ADD COLUMN "slugChangedAt" TIMESTAMP(3);
