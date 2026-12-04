"use server";

/**
 * Grant, end or cancel a vendor placement (T-809), and confirm or cancel a vendor's placement
 * order (T-814a). Each checks the operator's permission; the change and its audit row are
 * written together by placementRepo and placementOrderRepo
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { VendorCategory } from "@prisma/client";
import { requireOperator } from "@/server/auth/require-operator";
import { placementRepo } from "@/server/repositories/placement.repo";
import { VENDOR_CATEGORIES, isPlaceableCategory } from "@/lib/vendor-categories";
import { grantableMonths, monthLabel, monthRange } from "@/lib/placement-months";
import { describeMonths } from "@/lib/placement-pricing";
import { placementOrderRepo } from "@/server/repositories/placement-order.repo";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { orderEmailDetails, vendorEmailAddress } from "@/server/vendors/placement-orders";
import { orderPaidEmail, sendVendorEmails } from "@/server/vendors/vendor-emails";

export interface GrantFormState {
  error?: string;
  granted?: string;
}

const PLACEMENTS = "/dashboard/operator/placements";

const grantSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    // A pasted page link works too: https://.../vendors/mama-t -> mama-t
    .transform((value) => value.replace(/^.*\/vendors\//, "").replace(/[/?#].*$/, ""))
    .pipe(z.string().min(1, "Enter the vendor's page address, e.g. mama-t-s-kitchen")),
  category: z
    .string()
    .refine(
      (value): value is VendorCategory =>
        VENDOR_CATEGORIES.some((c) => c.value === value) &&
        isPlaceableCategory(value as VendorCategory),
      "Choose a category",
    ),
  month: z.string(),
  note: z.string().trim().max(200, "Keep the note under 200 characters.").optional(),
});

const GRANT_ERRORS = {
  "no-vendor": "No vendor has that page address.",
  "not-verified": "That vendor isn't verified yet. Placements are for verified vendors.",
  category: "That isn't one of the vendor's categories. Pick their main or an extra one.",
  overlap: "That vendor already has a placement in this category for that month.",
} as const;

export async function grantPlacement(
  _state: GrantFormState,
  formData: FormData,
): Promise<GrantFormState> {
  const operator = await requireOperator({ placement: ["grant"] });
  const parsed = grantSchema.safeParse({
    slug: formData.get("slug") ?? "",
    category: formData.get("category") ?? "",
    month: formData.get("month") ?? "",
    note: formData.get("note") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { slug, category, month, note } = parsed.data;
  if (!grantableMonths(new Date()).includes(month)) {
    return { error: "Choose this month or one of the next eleven." };
  }

  const result = await placementRepo.grant(operator, {
    slug,
    category: category as VendorCategory,
    month,
    note,
    ...monthRange(month),
  });
  if (!result.ok) return { error: GRANT_ERRORS[result.reason] };
  revalidatePath(PLACEMENTS);
  return { granted: `${result.placement.vendor.businessName}: ${monthLabel(month)}.` };
}

// End a running placement now, or cancel one that hasn't started
export async function endPlacement(placementId: string): Promise<void> {
  const operator = await requireOperator({ placement: ["grant"] });
  await placementRepo.end(operator, placementId, new Date());
  revalidatePath(PLACEMENTS);
}

export interface OrderFormState {
  error?: string;
  done?: string;
}

const CONFIRM_ERRORS = {
  missing: "That order doesn't exist any more. Reload the page.",
  status: "That order is already paid or cancelled. Reload the page.",
  "not-verified":
    "The vendor isn't verified now (suspended or under review), so it can't be placed. Refund the transfer and cancel the order.",
  category:
    "That category isn't one of the vendor's any more. Ask them, then refund or grant a month in another one.",
} as const;

const paymentRefSchema = z
  .string()
  .trim()
  .min(3, "Enter the bank's reference for the transfer (or its session ID).")
  .max(100, "Keep the reference under 100 characters.");

/**
 * A transfer quoting the order's reference arrived (T-814a): the order's months become PAID
 * placements, the vendor is emailed. The operator checks the amount in the bank before this
 */
export async function confirmPlacementOrder(
  orderId: string,
  _state: OrderFormState,
  formData: FormData,
): Promise<OrderFormState> {
  const operator = await requireOperator({ placement: ["grant"] });
  const paymentRef = paymentRefSchema.safeParse(formData.get("paymentRef") ?? "");
  if (!paymentRef.success) {
    return { error: paymentRef.error.issues[0]?.message ?? "Check the reference." };
  }
  const result = await placementOrderRepo.confirm(operator, orderId, paymentRef.data);
  if (!result.ok) return { error: CONFIRM_ERRORS[result.reason] };

  const profile = await vendorRepo.findById(result.order.vendorId);
  if (profile) {
    const to = await vendorEmailAddress(profile);
    if (to) {
      await sendVendorEmails(
        orderPaidEmail(
          to,
          orderEmailDetails(result.order, profile.businessName),
          describeMonths(result.months),
        ),
      );
    }
  }
  revalidatePath(PLACEMENTS);
  return { done: `Paid: ${describeMonths(result.months)}.` };
}

// An order nobody paid, or one refunded outside Attendly
export async function cancelPlacementOrder(
  orderId: string,
  _state: OrderFormState,
  formData: FormData,
): Promise<OrderFormState> {
  const operator = await requireOperator({ placement: ["grant"] });
  const note = z
    .string()
    .trim()
    .max(200, "Keep the note under 200 characters.")
    .safeParse(formData.get("note") ?? "");
  if (!note.success) return { error: note.error.issues[0]?.message ?? "Check the note." };
  const result = await placementOrderRepo.cancel(operator, orderId, note.data || undefined);
  if (!result.ok) return { error: CONFIRM_ERRORS[result.reason] };
  revalidatePath(PLACEMENTS);
  return { done: "Cancelled." };
}
