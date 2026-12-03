import type { Metadata } from "next";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { VerificationPanel } from "./verification-panel";

export const metadata: Metadata = { title: "Verification · Attendly" };

/**
 * Verifying the business (T-806): the documents its country and business kind require,
 * uploads, and Submit for review. Without a profile, /dashboard/vendor/new
 */
export default async function VendorVerificationPage() {
  const { profile } = await requireVendorProfile();
  const documents = await vendorDocumentRepo.list(profile.id);

  return (
    <main className="px-6 pt-12 pb-18">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-mono text-[13px] text-slate">
          VENDOR · {categoryLabel(profile.category).toUpperCase()} ·{" "}
          {regionName(profile.country, profile.region).toUpperCase()}
        </p>
        <h1 className="mt-2 font-display text-[clamp(2.75rem,6vw,4.5rem)] leading-none font-extrabold tracking-tight break-words">
          {profile.businessName}
        </h1>
        <div className="mt-6">
          <VendorNav />
        </div>

        <VerificationPanel
          profile={{
            status: profile.status,
            country: profile.country,
            businessKind: profile.businessKind,
            registrationNumber: profile.registrationNumber,
            rejectionReason: profile.rejectionReason,
            verifiedAt: profile.verifiedAt?.toISOString() ?? null,
          }}
          initialDocuments={documents.map((doc) => ({
            ...doc,
            createdAt: doc.createdAt.toISOString(),
            reviewedAt: doc.reviewedAt?.toISOString() ?? null,
          }))}
        />
      </div>
    </main>
  );
}
