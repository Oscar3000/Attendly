/**
 * Request schema for ordering placement months (T-814a)
 */
import "server-only";
import { z } from "zod";
import type { VendorCategory } from "@prisma/client";
import { ORDER_MONTHS_MAX } from "@/lib/placement-pricing";
import { VENDOR_CATEGORIES, isPlaceableCategory } from "@/lib/vendor-categories";

// POST /api/vendor/placement-orders
export const placementOrderSchema = z.object({
  category: z
    .string()
    .refine(
      (value): value is VendorCategory =>
        VENDOR_CATEGORIES.some((c) => c.value === value) &&
        isPlaceableCategory(value as VendorCategory),
      "Choose a category",
    )
    .transform((value) => value as VendorCategory),
  months: z
    .number()
    .int()
    .min(1, "Buy at least one month")
    .max(ORDER_MONTHS_MAX, `Buy at most ${ORDER_MONTHS_MAX} months at a time`),
  startNextMonth: z.boolean().default(false),
});
