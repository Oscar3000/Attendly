/**
 * The vendor profile editor's writes (T-804): saving the profile, and publishing or
 * unpublishing it. The rules (src/lib/vendor-profile.ts and the status transitions in
 * docs/decisions/vendors.md) are enforced here, whatever the form showed:
 *
 * - the slug changes once, never to a reserved word or another vendor's
 * - changing a reviewed field (business name, registration number, kind, country) on a VERIFIED
 *   or PUBLISHED profile sends it back to PENDING_REVIEW, once the vendor has acknowledged it;
 *   a SUSPENDED profile can't change them at all
 * - a PUBLISHED profile keeps what publishing needed (a description, a contact method)
 * - publishing needs VERIFIED and every requirement; unpublishing goes back to VERIFIED
 *
 * Status changes are conditional on the status read, so they never overwrite an operator's
 * decision made in between (409)
 */
import "server-only";
import { Prisma, type VendorStatus } from "@prisma/client";
import {
  DESCRIPTION_PUBLISH_MIN,
  PUBLISH_REQUIREMENTS,
  changeNeedsReview,
  changedReviewedFields,
  publishGaps,
  slugError,
} from "@/lib/vendor-profile";
import { ApiError, BadRequestError, ConflictError } from "@/server/http/errors";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import type { UpdateVendorProfileInput } from "@/server/validation/vendor.schemas";
import { notifyVerifiers } from "./vendor-emails";

// The same shape as a zod 400 (z.flattenError), so the form shows it under the field
const fieldError = (field: string, message: string) =>
  new BadRequestError("Invalid request body", {
    formErrors: [],
    fieldErrors: { [field]: [message] },
  });

export const CHANGED_MEANWHILE = "Your profile changed while you were editing. Reload the page.";

const isSlugTaken = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2002" &&
  JSON.stringify(error.meta?.target ?? "").includes("slug");

// What the editor shows the vendor about their own profile (no operator or account ids)
export function ownVendorProfile(profile: VendorProfile) {
  return {
    id: profile.id,
    slug: profile.slug,
    slugChangedAt: profile.slugChangedAt,
    status: profile.status,
    publishedAt: profile.publishedAt,
    businessName: profile.businessName,
    businessKind: profile.businessKind,
    registrationNumber: profile.registrationNumber,
    category: profile.category,
    secondaryCategories: profile.secondaryCategories,
    specialty: profile.specialty,
    description: profile.description,
    country: profile.country,
    region: profile.region,
    serviceArea: profile.serviceArea,
    currency: profile.currency,
    priceBand: profile.priceBand,
    eventTypes: profile.eventTypes,
    phone: profile.phone,
    whatsapp: profile.whatsapp,
    website: profile.website,
    instagram: profile.instagram,
    contactEmail: profile.contactEmail,
    showPhonePublicly: profile.showPhonePublicly,
    // Why the last review failed (T-806), until the vendor resubmits
    rejectionReason: profile.rejectionReason,
  };
}

export async function updateVendorProfile(
  profile: VendorProfile,
  input: UpdateVendorProfileInput,
  now = new Date(),
): Promise<VendorProfile> {
  const { acknowledgeReview, slug, ...fields } = input;

  // The address: once, and only to a free, unreserved one
  let slugUpdate: { slug: string; slugChangedAt: Date } | undefined;
  if (slug !== profile.slug) {
    if (profile.slugChangedAt) {
      throw fieldError("slug", "You've already changed your page address once");
    }
    const invalid = slugError(slug);
    if (invalid) throw fieldError("slug", invalid);
    slugUpdate = { slug, slugChangedAt: now };
  }

  // Changing what an operator verified
  let statusUpdate: { status: VendorStatus; submittedAt: Date; publishedAt?: null } | undefined;
  const reviewedChanges = changedReviewedFields(profile, fields);
  if (profile.status === "SUSPENDED" && reviewedChanges.length > 0) {
    throw new ConflictError(
      "Your listing is suspended, so its business details can't change. Contact us.",
    );
  }
  if (changeNeedsReview(profile.status, profile, fields)) {
    if (!acknowledgeReview) {
      throw new ApiError(409, "Changing these details sends your profile back for verification", {
        requiresReview: true,
        fields: reviewedChanges,
      });
    }
    // Back in the verification queue, as of now (T-806)
    statusUpdate = {
      status: "PENDING_REVIEW",
      submittedAt: now,
      ...(profile.status === "PUBLISHED" ? { publishedAt: null } : {}),
    };
  }

  // A live page keeps what it needed to go live (images are T-805's to guard)
  if (profile.status === "PUBLISHED" && !statusUpdate) {
    const gaps = publishGaps(fields, 1);
    if (gaps.includes("description")) {
      throw fieldError(
        "description",
        `Your page is live, so it needs at least ${DESCRIPTION_PUBLISH_MIN} characters here`,
      );
    }
    if (gaps.includes("contact")) {
      throw fieldError("phone", "Your page is live: keep at least one way for hosts to reach you");
    }
  }

  let updated: VendorProfile | undefined;
  try {
    updated = await vendorRepo.update(
      profile.id,
      { ...fields, ...slugUpdate, ...statusUpdate },
      // Only a status change needs the status to be as read; edits to other fields don't
      statusUpdate ? { status: profile.status } : undefined,
    );
  } catch (error) {
    if (isSlugTaken(error)) throw fieldError("slug", "Another vendor has that address");
    throw error;
  }
  if (!updated) throw new ConflictError(CHANGED_MEANWHILE);
  if (statusUpdate) await notifyVerifiers(updated.businessName, "changed");
  return updated;
}

// VERIFIED -> PUBLISHED, with every requirement met. Publishing a live page again is a no-op
export async function publishVendor(
  profile: VendorProfile,
  now = new Date(),
): Promise<VendorProfile> {
  if (profile.status === "PUBLISHED") return profile;
  if (profile.status !== "VERIFIED") {
    throw new ConflictError("Your business needs to be verified before your page can go live");
  }

  // Checked under the profile's lock, so a photo deleted meanwhile (T-805) can't slip past
  const updated = await vendorRepo.publish(profile.id, now, (current, imageCount) => {
    if (current.status !== "VERIFIED") throw new ConflictError(CHANGED_MEANWHILE);
    const gaps = publishGaps(current, imageCount);
    if (gaps.length > 0) {
      throw new BadRequestError("Your profile isn't ready to publish", {
        gaps,
        missing: gaps.map((gap) => PUBLISH_REQUIREMENTS[gap]),
      });
    }
  });
  if (!updated) throw new ConflictError(CHANGED_MEANWHILE);
  return updated;
}

// PUBLISHED -> VERIFIED: off the directory, still verified. Unpublishing a hidden page is a no-op
export async function unpublishVendor(profile: VendorProfile): Promise<VendorProfile> {
  if (profile.status === "VERIFIED") return profile;
  if (profile.status !== "PUBLISHED") {
    throw new ConflictError("Your page isn't published");
  }

  const updated = await vendorRepo.update(
    profile.id,
    { status: "VERIFIED", publishedAt: null },
    { status: "PUBLISHED" },
  );
  if (!updated) throw new ConflictError(CHANGED_MEANWHILE);
  return updated;
}
