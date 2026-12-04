"use server";

/**
 * Moderating a vendor (T-813): suspend, reinstate, revoke verification; and their reviews
 * (T-817c): hide, show again. Each checks the operator's permission; the change and its audit
 * row are written together by the repository, and the vendor is emailed after a status change
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOperator } from "@/server/auth/require-operator";
import {
  operatorVendorRepo,
  type ModerationResult,
} from "@/server/repositories/operator-vendor.repo";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { vendorReviewRepo, type ModerateResult } from "@/server/repositories/vendor-review.repo";
import { HIDE_REASON_MAX } from "@/lib/vendor-reviews";
import {
  reinstatedEmail,
  revokedEmail,
  sendVendorEmails,
  suspendedEmail,
} from "@/server/vendors/vendor-emails";
import type { VendorProfile } from "@prisma/client";
import type { Email } from "@/server/email/send-email";

export interface ModerationFormState {
  error?: string;
  done?: string;
}

const reasonSchema = z
  .string()
  .trim()
  .min(1, "Give a reason. The vendor sees it.")
  .max(500, "Keep the reason under 500 characters.");

const vendorPath = (id: string) => `/dashboard/operator/vendors/${id}`;

const STATUS_ERROR = {
  missing: "This vendor no longer exists.",
  status: "The vendor's status changed meanwhile. Reload the page.",
  own: "This is your own business. Another operator must moderate it.",
} as const;

async function finish(
  result: ModerationResult,
  done: string,
  email: (to: string, profile: VendorProfile) => Email,
): Promise<ModerationFormState> {
  if (!result.ok) return { error: STATUS_ERROR[result.reason] };
  const to = result.profile.contactEmail ?? (await vendorRepo.ownerEmail(result.profile.userId));
  if (to) await sendVendorEmails(email(to, result.profile));
  revalidatePath(vendorPath(result.profile.id));
  revalidatePath("/dashboard/operator/vendors");
  return { done };
}

export async function suspendVendor(
  vendorId: string,
  _state: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const operator = await requireOperator({ vendor: ["suspend"] });
  const reason = reasonSchema.safeParse(formData.get("reason") ?? "");
  if (!reason.success) return { error: reason.error.issues[0]?.message ?? "Check the reason." };
  return finish(
    await operatorVendorRepo.suspend(operator, vendorId, reason.data),
    "Suspended.",
    (to, profile) => suspendedEmail(to, profile.businessName, reason.data),
  );
}

// Its form state is unused: reinstating takes no input
export async function reinstateVendor(vendorId: string): Promise<ModerationFormState> {
  const operator = await requireOperator({ vendor: ["suspend"] });
  return finish(
    await operatorVendorRepo.reinstate(operator, vendorId),
    "Reinstated.",
    (to, profile) => reinstatedEmail(to, profile.businessName, profile.status === "VERIFIED"),
  );
}

export async function revokeVerification(
  vendorId: string,
  _state: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const operator = await requireOperator({ vendor: ["verify"] });
  const reason = reasonSchema.safeParse(formData.get("reason") ?? "");
  if (!reason.success) return { error: reason.error.issues[0]?.message ?? "Check the reason." };
  return finish(
    await operatorVendorRepo.revoke(operator, vendorId, reason.data),
    "Verification revoked; the vendor is back in the queue.",
    (to, profile) => revokedEmail(to, profile.businessName, reason.data),
  );
}

const REVIEW_ERROR = {
  missing: "This review no longer exists.",
  already: "Someone changed this review meanwhile. Reload the page.",
  own: "This review is of your own business. Another operator must moderate it.",
} as const;

function reviewDone(result: ModerateResult, done: string): ModerationFormState {
  if (!result.ok) return { error: REVIEW_ERROR[result.reason] };
  revalidatePath(vendorPath(result.vendorId));
  return { done };
}

// Hide a review (T-817c): it leaves the vendor's page, summary and cards; its author sees why
export async function hideReview(
  reviewId: string,
  _state: ModerationFormState,
  formData: FormData,
): Promise<ModerationFormState> {
  const operator = await requireOperator({ vendor: ["suspend"] });
  const reason = z
    .string()
    .trim()
    .min(1, "Give a reason. The review's author sees it.")
    .max(HIDE_REASON_MAX, `Keep the reason under ${HIDE_REASON_MAX} characters.`)
    .safeParse(formData.get("reason") ?? "");
  if (!reason.success) return { error: reason.error.issues[0]?.message ?? "Check the reason." };
  return reviewDone(
    await vendorReviewRepo.setHidden(operator, reviewId, { reason: reason.data }),
    "Hidden.",
  );
}

export async function unhideReview(reviewId: string): Promise<ModerationFormState> {
  const operator = await requireOperator({ vendor: ["suspend"] });
  return reviewDone(await vendorReviewRepo.setHidden(operator, reviewId, null), "Shown again.");
}
