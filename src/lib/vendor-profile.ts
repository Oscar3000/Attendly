/**
 * The vendor profile's rules (T-804, docs/decisions/vendors.md section 5): field limits, the
 * slug a vendor may choose, what a profile needs before it can be published, and which changes
 * send a verified profile back for review. Shared by the editor and the server, which enforces them
 */
import type { VendorStatus } from "@prisma/client";
import { isReservedSlug } from "./reserved-slugs";
import { vendorCountry } from "./vendor-countries";

export const BUSINESS_NAME_MAX = 80;
export const DESCRIPTION_MAX = 2000;
// Hosts need more than a line to go on; a draft can be shorter
export const DESCRIPTION_PUBLISH_MIN = 80;
export const SPECIALTY_MAX = 60;
export const SERVICE_AREA_MAX = 120;
// The gallery (T-805): photos per profile, and their total size once re-encoded, so the bytes
// stored in Postgres stay bounded (a 2000px WebP is usually well under 1 MB)
export const MAX_VENDOR_IMAGES = 12;
export const MAX_GALLERY_BYTES = 24 * 1024 * 1024;
export const SLUG_MIN = 3;
export const SLUG_MAX = 60;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Why a slug the vendor typed can't be their address; undefined when it can (if it's free)
export function slugError(slug: string): string | undefined {
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) {
    return `Use ${SLUG_MIN} to ${SLUG_MAX} characters`;
  }
  if (!SLUG_PATTERN.test(slug)) {
    return "Use lowercase letters, numbers and single hyphens, e.g. mama-t-kitchen";
  }
  if (isReservedSlug(slug)) return "That address is reserved. Try another";
  return undefined;
}

// Publish / Unpublish is only offered once the business is verified
export const canPublish = (status: VendorStatus): boolean =>
  status === "VERIFIED" || status === "PUBLISHED";

export interface PublishableFields {
  description: string;
  phone: string | null;
  whatsapp: string | null;
  website: string | null;
  instagram: string | null;
}

export type PublishGap = "description" | "image" | "contact";

export const PUBLISH_REQUIREMENTS: Record<PublishGap, string> = {
  description: `A description of at least ${DESCRIPTION_PUBLISH_MIN} characters`,
  image: "At least one photo",
  contact: "A way to reach you: phone, WhatsApp, website or Instagram",
};

// What the profile still lacks before it can go live; [] when nothing
export function publishGaps(profile: PublishableFields, imageCount: number): PublishGap[] {
  const gaps: PublishGap[] = [];
  if (profile.description.trim().length < DESCRIPTION_PUBLISH_MIN) gaps.push("description");
  if (imageCount < 1) gaps.push("image");
  if (!profile.phone && !profile.whatsapp && !profile.website && !profile.instagram) {
    gaps.push("contact");
  }
  return gaps;
}

export interface ReviewedFields {
  businessName: string;
  businessKind: "REGISTERED" | "SOLE_TRADER";
  registrationNumber: string | null;
  country: string;
}

/**
 * The fields an operator checked against the documents. Changing one after verification sends
 * the profile back to PENDING_REVIEW: the business name and registration number (T-804), and
 * the business kind and country, which decide which documents were checked
 */
export const REVIEWED_FIELDS = [
  "businessName",
  "businessKind",
  "registrationNumber",
  "country",
] as const satisfies readonly (keyof ReviewedFields)[];

export const changedReviewedFields = (
  before: ReviewedFields,
  after: ReviewedFields,
): (keyof ReviewedFields)[] => REVIEWED_FIELDS.filter((field) => before[field] !== after[field]);

// A verified (or live) profile whose reviewed fields change is checked again
export const changeNeedsReview = (
  status: VendorStatus,
  before: ReviewedFields,
  after: ReviewedFields,
): boolean =>
  (status === "VERIFIED" || status === "PUBLISHED") &&
  changedReviewedFields(before, after).length > 0;

// The business's country asks for a registration number for this kind (a registered business)
export const needsRegistrationNumber = ({
  country,
  businessKind,
}: Pick<ReviewedFields, "country" | "businessKind">): boolean =>
  vendorCountry(country)?.businessKinds[businessKind].registrationNumber !== undefined;

/**
 * A profile ready to submit for verification (the status card's first step): what publishing
 * needs, plus the registration number a registered business is checked against
 */
export const isProfileComplete = (
  profile: PublishableFields & ReviewedFields,
  imageCount: number,
): boolean =>
  publishGaps(profile, imageCount).length === 0 &&
  (!needsRegistrationNumber(profile) || Boolean(profile.registrationNumber));
