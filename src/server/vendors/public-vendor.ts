/**
 * What /vendors/[slug] shows (T-808), shared by the page, its metadata and its link preview.
 * The public sees a profile only while it's listed (PUBLISHED, owner not banned); its owner and
 * operators see it in any status, as a preview
 */
import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/server/auth/current-user";
import { operatorRoleOf } from "@/lib/operator-roles";
import { vendorBookingRepo } from "@/server/repositories/vendor-booking.repo";
import { vendorImageRepo } from "@/server/repositories/vendor-image.repo";
import { vendorCountry } from "@/lib/vendor-countries";
import {
  AVAILABILITY_MONTHS,
  addDays,
  addMonths,
  dateRangeBounds,
  localDate,
  monthOf,
} from "@/lib/vendor-bookings";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";

export interface VendorPage {
  profile: VendorProfile;
  imageIds: string[];
  // False for an owner's or operator's preview of a profile the public can't see
  listed: boolean;
  // The signed-in owner, who gets a link to edit
  ownerViewing: boolean;
  // Attendly staff, whose visits aren't counted as views (T-815)
  operatorViewing: boolean;
  signedIn: boolean;
  // Who's looking, to fill in the inquiry form (T-811) and offer a review (T-817)
  viewer: { id: string; name: string; email: string; emailVerified: boolean } | null;
  // Taken dates ahead, when the vendor shows them (T-810); null when they don't
  availability: { today: string; takenDays: string[] } | null;
}

// The listed profile only: for the link preview image, which is fetched without a session
export const getListedVendor = cache((slug: string) => vendorRepo.getBySlug(slug));

export const getVendorPage = cache(async (slug: string): Promise<VendorPage | undefined> => {
  const user = await getCurrentUser();
  const viewer = user && { userId: user.id, isOperator: operatorRoleOf(user.role) !== null };
  const profile = await vendorRepo.getBySlug(slug, viewer);
  if (!profile) return undefined;

  const ownerViewing = profile.userId === user?.id;
  // Owners and operators were let through whatever the status: is the public let through too?
  const listed = viewer ? (await getListedVendor(slug)) !== undefined : true;
  const imageIds = (await vendorImageRepo.list(profile.id)).map(({ id }) => id);
  return {
    profile,
    imageIds,
    listed,
    ownerViewing,
    operatorViewing: viewer?.isOperator ?? false,
    signedIn: user !== null,
    viewer: user && {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
    },
    availability: profile.showAvailability ? await availabilityOf(profile) : null,
  };
});

// The next AVAILABILITY_MONTHS of taken days, from today on the vendor's country's clock
async function availabilityOf(profile: VendorProfile) {
  const timeZone = vendorCountry(profile.country)?.timeZone ?? "UTC";
  const today = localDate(new Date(), timeZone);
  const last = addDays(`${addMonths(monthOf(today), AVAILABILITY_MONTHS)}-01`, -1);
  const bounds = dateRangeBounds(today, last);
  const takenDays = await vendorBookingRepo.takenDays(profile.id, bounds.from, bounds.to);
  return { today, takenDays: takenDays.filter((day) => day >= today && day <= last) };
}

// Why a preview isn't public, for its banner
export function previewReason(profile: VendorProfile): string {
  switch (profile.status) {
    case "PUBLISHED":
      return "Hidden from hosts while the owner's account is suspended.";
    case "VERIFIED":
      return "Verified, not published yet.";
    case "PENDING_REVIEW":
      return "Under review.";
    case "REJECTED":
      return "Verification needs changes.";
    case "SUSPENDED":
      return "Suspended by Attendly.";
    case "DRAFT":
      return "A draft.";
  }
}
