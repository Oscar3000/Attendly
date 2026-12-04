import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { getCurrentUser } from "@/server/auth/current-user";
import { vendorRepo, type VendorCard } from "@/server/repositories/vendor.repo";
import { countVendorStat } from "@/server/vendors/vendor-stats";
import { LandingHero } from "@/components/landing/landing-hero";
import { LandingSections } from "@/components/landing/landing-sections";
import type { LandingVendor, LandingVendorsData } from "@/components/landing/landing-vendors";

export const metadata: Metadata = {
  title: { absolute: "Attendly · Invitations, RSVPs and guest lists for your events" },
};

/**
 * Product landing page (T-409). Each event's own page is /e/[slug]. Signed-in hosts are offered
 * their events instead of sign-up; like middleware this only checks the session cookie is
 * present, and /dashboard sends a stale one to /login. Vendors also get their vendor dashboard
 * (T-803), which needs the account, so only signed-in visitors cost a lookup. The vendor section
 * (T-809) is read on every visit: placed vendors come in a new order each time
 */
// How many of the newest vendors stand in while nobody has a placement (the card makes 8)
const NEWEST_SHOWN = 7;

// What the vendor section shows (T-809): placed vendors in a new order on every visit, or the
// newest. Only card fields cross to the client component
async function landingVendors(): Promise<LandingVendorsData> {
  const toLanding = ({
    id,
    slug,
    businessName,
    category,
    specialty,
    country,
    region,
    priceBand,
    excerpt,
    coverImageId,
    sponsored,
    rating,
  }: VendorCard): LandingVendor => ({
    id,
    slug,
    businessName,
    category,
    specialty,
    country,
    region,
    priceBand,
    excerpt,
    coverImageId,
    sponsored,
    rating,
  });
  const placed = await vendorRepo.listPlacedNow();
  if (placed.length > 0) {
    return {
      placed: placed.map(({ category, vendor }) => ({ category, vendor: toLanding(vendor) })),
      newest: [],
    };
  }
  const { vendors } = await vendorRepo.list({}, 1);
  return { placed: [], newest: vendors.slice(0, NEWEST_SHOWN).map(toLanding) };
}

export default async function HomePage() {
  const signedIn = getSessionCookie(await headers()) !== null;
  const user = signedIn ? await getCurrentUser() : null;
  const vendor = user ? (await vendorRepo.getByUserId(user.id)) !== undefined : false;

  const vendors = await landingVendors();
  // Every vendor sent to the section is in its All tab, or is the newest shown (T-815)
  await countVendorStat("homepageImpressions", [
    ...vendors.placed.map(({ vendor }) => vendor.id),
    ...vendors.newest.map(({ id }) => id),
  ]);

  return (
    <main>
      <LandingHero signedIn={signedIn} vendor={vendor} />
      <LandingSections signedIn={signedIn} vendor={vendor} vendors={vendors} />
    </main>
  );
}
