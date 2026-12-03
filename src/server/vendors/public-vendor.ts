/**
 * What /vendors/[slug] shows (T-808), shared by the page, its metadata and its link preview.
 * The public sees a profile only while it's listed (PUBLISHED, owner not banned); its owner and
 * operators see it in any status, as a preview
 */
import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/server/auth/current-user";
import { operatorRoleOf } from "@/lib/operator-roles";
import { vendorImageRepo } from "@/server/repositories/vendor-image.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";

export interface VendorPage {
  profile: VendorProfile;
  imageIds: string[];
  // False for an owner's or operator's preview of a profile the public can't see
  listed: boolean;
  // The signed-in owner, who gets a link to edit
  ownerViewing: boolean;
  signedIn: boolean;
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
  return { profile, imageIds, listed, ownerViewing, signedIn: user !== null };
});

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
