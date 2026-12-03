/**
 * Request schemas for the vendor API (Phase 8). Limits come from docs/decisions/vendors.md
 */
import "server-only";
import { z } from "zod";
import { VENDOR_CATEGORIES } from "@/lib/vendor-categories";
import { isRegionOf, vendorCountry } from "@/lib/vendor-countries";
import { eventTypeSchema } from "./event.schemas";

export const BUSINESS_NAME_MAX = 80;
export const DESCRIPTION_MAX = 2000;

const categoryValues = VENDOR_CATEGORIES.map(({ value }) => value) as [
  (typeof VENDOR_CATEGORIES)[number]["value"],
  ...(typeof VENDOR_CATEGORIES)[number]["value"][],
];

/**
 * POST /api/vendor (T-803): the first details of a business. The rest (contacts, secondary
 * categories, registration number...) comes in the profile editor (T-804)
 */
export const createVendorSchema = z
  .object({
    businessName: z
      .string()
      .trim()
      .min(2, "Enter your business name")
      .max(BUSINESS_NAME_MAX, `Keep it under ${BUSINESS_NAME_MAX} characters`),
    businessKind: z.enum(["REGISTERED", "SOLE_TRADER"], "Choose how your business is set up"),
    category: z.enum(categoryValues, "Choose what you do"),
    country: z.string().refine((code) => vendorCountry(code) !== undefined, {
      message: "Attendly isn't open to vendors in this country yet",
    }),
    region: z.string().min(1, "Choose where you're based"),
    description: z
      .string()
      .trim()
      .min(1, "Describe your business in a sentence or two")
      .max(DESCRIPTION_MAX, `Keep it under ${DESCRIPTION_MAX} characters`),
    eventTypes: z
      .array(eventTypeSchema)
      .min(1, "Choose at least one kind of event")
      .transform((types) => [...new Set(types)]),
    acceptTerms: z.literal(true, "Accept the terms to continue"),
  })
  .superRefine((input, ctx) => {
    if (vendorCountry(input.country) && !isRegionOf(input.country, input.region)) {
      ctx.addIssue({ code: "custom", path: ["region"], message: "Choose where you're based" });
    }
  });

export type CreateVendorInput = z.infer<typeof createVendorSchema>;
