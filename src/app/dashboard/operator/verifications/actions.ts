"use server";

/**
 * Approve or reject a vendor under review (T-806). Each checks the operator's permission; the
 * decision, its audit row and the vendor's email happen in reviewVendor()
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOperator } from "@/server/auth/require-operator";
import {
  REJECTION_REASON_MAX,
  reviewVendor,
  type ReviewOutcome,
} from "@/server/vendors/vendor-review";

export interface ReviewFormState {
  error?: string;
  done?: "approved" | "rejected";
}

const QUEUE = "/dashboard/operator/verifications";

const reasonSchema = z
  .string()
  .trim()
  .min(1, "Say what's wrong and what to fix. The vendor sees this.")
  .max(REJECTION_REASON_MAX, `Keep it under ${REJECTION_REASON_MAX} characters.`);

const errors: Record<Exclude<ReviewOutcome, { ok: true }>["error"], string> = {
  missing: "This vendor no longer exists.",
  own: "This is your own business. Another operator must review it.",
  decided: "Someone already decided on this vendor, or it changed. Reload the queue.",
};

// Its form state is unused: an approval takes no input
export async function approveVendor(vendorId: string): Promise<ReviewFormState> {
  const operator = await requireOperator({ vendor: ["verify"] });
  const outcome = await reviewVendor(operator, vendorId, { approve: true });
  revalidatePath(QUEUE);
  return outcome.ok ? { done: "approved" } : { error: errors[outcome.error] };
}

export async function rejectVendor(
  vendorId: string,
  _state: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const operator = await requireOperator({ vendor: ["verify"] });
  const reason = reasonSchema.safeParse(formData.get("reason") ?? "");
  if (!reason.success) return { error: reason.error.issues[0]?.message ?? "Check the reason." };

  const outcome = await reviewVendor(operator, vendorId, { approve: false, reason: reason.data });
  revalidatePath(QUEUE);
  return outcome.ok ? { done: "rejected" } : { error: errors[outcome.error] };
}
