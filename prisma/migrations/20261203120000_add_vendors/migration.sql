-- CreateEnum
CREATE TYPE "vendor_category" AS ENUM ('PHOTOGRAPHY', 'VIDEOGRAPHY', 'CATERING', 'VENUE', 'DJ_MUSIC', 'LIVE_BAND', 'PLANNING', 'DECOR_FLORALS', 'CAKE_DESSERTS', 'MAKEUP_HAIR', 'ATTIRE_TAILORING', 'ASO_EBI_FABRICS', 'TRANSPORT', 'MC_HOST', 'RENTALS', 'SECURITY_USHERS', 'OTHER');

-- CreateEnum
CREATE TYPE "vendor_business_kind" AS ENUM ('REGISTERED', 'SOLE_TRADER');

-- CreateEnum
CREATE TYPE "vendor_status" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'VERIFIED', 'PUBLISHED', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "vendor_document_kind" AS ENUM ('CAC_CERTIFICATE', 'GOVERNMENT_ID', 'SELFIE', 'OTHER');

-- CreateEnum
CREATE TYPE "vendor_placement_source" AS ENUM ('MANUAL', 'PAID');

-- CreateTable
CREATE TABLE "vendor_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "businessKind" "vendor_business_kind" NOT NULL,
    "registrationNumber" TEXT,
    "category" "vendor_category" NOT NULL,
    "secondaryCategories" "vendor_category"[] DEFAULT ARRAY[]::"vendor_category"[],
    "specialty" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "serviceArea" TEXT,
    "currency" TEXT NOT NULL,
    "priceBand" INTEGER,
    "eventTypes" "event_type"[] DEFAULT ARRAY[]::"event_type"[],
    "phone" TEXT,
    "whatsapp" TEXT,
    "website" TEXT,
    "instagram" TEXT,
    "contactEmail" TEXT,
    "showPhonePublicly" BOOLEAN NOT NULL DEFAULT false,
    "status" "vendor_status" NOT NULL DEFAULT 'DRAFT',
    "verifiedAt" TIMESTAMP(3),
    "verifiedByUserId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_documents" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "kind" "vendor_document_kind" NOT NULL,
    "bytes" BYTEA NOT NULL,
    "contentType" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_images" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "contentType" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_placements" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "category" "vendor_category" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "source" "vendor_placement_source" NOT NULL,
    "paymentRef" TEXT,
    "amountPaid" INTEGER,
    "currency" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_placements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vendor_profiles_userId_key" ON "vendor_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_profiles_slug_key" ON "vendor_profiles"("slug");

-- CreateIndex
CREATE INDEX "vendor_profiles_status_category_idx" ON "vendor_profiles"("status", "category");

-- CreateIndex
CREATE INDEX "vendor_profiles_status_country_idx" ON "vendor_profiles"("status", "country");

-- CreateIndex
CREATE INDEX "vendor_documents_vendorId_idx" ON "vendor_documents"("vendorId");

-- CreateIndex
CREATE INDEX "vendor_images_vendorId_position_idx" ON "vendor_images"("vendorId", "position");

-- CreateIndex
CREATE INDEX "vendor_placements_category_startsAt_endsAt_idx" ON "vendor_placements"("category", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "vendor_placements_vendorId_idx" ON "vendor_placements"("vendorId");

-- AddForeignKey
ALTER TABLE "vendor_profiles" ADD CONSTRAINT "vendor_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_profiles" ADD CONSTRAINT "vendor_profiles_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_documents" ADD CONSTRAINT "vendor_documents_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_images" ADD CONSTRAINT "vendor_images_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_placements" ADD CONSTRAINT "vendor_placements_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_placements" ADD CONSTRAINT "vendor_placements_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Rules Prisma can't express (docs/decisions/vendors.md); the app validates them first
ALTER TABLE "vendor_profiles" ADD CONSTRAINT "vendor_profiles_priceBand_check" CHECK ("priceBand" BETWEEN 1 AND 4);
ALTER TABLE "vendor_profiles" ADD CONSTRAINT "vendor_profiles_secondaryCategories_check" CHECK (cardinality("secondaryCategories") <= 2 AND NOT ("category" = ANY("secondaryCategories")));
ALTER TABLE "vendor_placements" ADD CONSTRAINT "vendor_placements_category_check" CHECK ("category" <> 'OTHER');
ALTER TABLE "vendor_placements" ADD CONSTRAINT "vendor_placements_period_check" CHECK ("endsAt" > "startsAt");
ALTER TABLE "vendor_placements" ADD CONSTRAINT "vendor_placements_amountPaid_check" CHECK ("amountPaid" >= 0);
