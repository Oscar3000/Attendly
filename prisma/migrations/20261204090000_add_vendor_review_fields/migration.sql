-- T-806: when a vendor last asked for review (the operator queue is oldest first), and the
-- reason an operator gave when rejecting, which the vendor sees until they resubmit
ALTER TABLE "vendor_profiles" ADD COLUMN "submittedAt" TIMESTAMP(3);
ALTER TABLE "vendor_profiles" ADD COLUMN "rejectionReason" TEXT;

CREATE INDEX "vendor_profiles_status_submittedAt_idx" ON "vendor_profiles"("status", "submittedAt");
