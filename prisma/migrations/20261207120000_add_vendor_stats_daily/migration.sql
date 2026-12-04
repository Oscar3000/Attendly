-- CreateTable
CREATE TABLE "vendor_stats_daily" (
    "vendorId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "profileViews" INTEGER NOT NULL DEFAULT 0,
    "homepageImpressions" INTEGER NOT NULL DEFAULT 0,
    "directoryImpressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "vendor_stats_daily_pkey" PRIMARY KEY ("vendorId","day")
);

-- AddForeignKey
ALTER TABLE "vendor_stats_daily" ADD CONSTRAINT "vendor_stats_daily_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
