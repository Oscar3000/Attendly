"use server";

/**
 * Grant, end or cancel a vendor placement (T-809). Each checks the operator's permission; the
 * change and its audit row are written together by placementRepo
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { VendorCategory } from "@prisma/client";
import { requireOperator } from "@/server/auth/require-operator";
import { placementRepo } from "@/server/repositories/placement.repo";
import { VENDOR_CATEGORIES, isPlaceableCategory } from "@/lib/vendor-categories";
import { grantableMonths, monthLabel, monthRange } from "@/lib/placement-months";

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
