import type { Metadata } from "next";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { ownVendorProfile } from "@/server/vendors/update-vendor-profile";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Vendor profile · Attendly" };

/**
 * The vendor profile editor (T-804): every public field, the page address, and Publish /
 * Unpublish once the business is verified. Without a profile, /dashboard/vendor/new
 */
export default async function VendorProfilePage() {
  const { user, profile } = await requireVendorProfile();
  const imageCount = await vendorRepo.countImages(profile.id);
  const own = ownVendorProfile(profile);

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

        <ProfileForm
          // Dates cross to the client as strings, as the API returns them
          initial={{
            ...own,
            slugChangedAt: own.slugChangedAt?.toISOString() ?? null,
            publishedAt: own.publishedAt?.toISOString() ?? null,
          }}
          imageCount={imageCount}
          accountEmail={user.email}
        />
      </div>
    </main>
  );
}
