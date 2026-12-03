import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { getCurrentUser } from "@/server/auth/current-user";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { LandingHero } from "@/components/landing/landing-hero";
import { LandingSections } from "@/components/landing/landing-sections";

export const metadata: Metadata = {
  title: { absolute: "Attendly · Invitations, RSVPs and guest lists for your events" },
};

/**
 * Product landing page (T-409). Each event's own page is /e/[slug]. Signed-in hosts are offered
 * their events instead of sign-up; like middleware this only checks the session cookie is
 * present, and /dashboard sends a stale one to /login. Vendors also get their vendor dashboard
 * (T-803), which needs the account, so only signed-in visitors cost a lookup
 */
export default async function HomePage() {
  const signedIn = getSessionCookie(await headers()) !== null;
  const user = signedIn ? await getCurrentUser() : null;
  const vendor = user ? (await vendorRepo.getByUserId(user.id)) !== undefined : false;

  return (
    <main>
      <LandingHero signedIn={signedIn} vendor={vendor} />
      <LandingSections signedIn={signedIn} vendor={vendor} />
    </main>
  );
}
