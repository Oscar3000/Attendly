/**
 * Request schemas for the vendor API (Phase 8). Limits come from docs/decisions/vendors.md,
 * through src/lib/vendor-profile.ts so the forms show the same ones
 */
import "server-only";
import { z } from "zod";
import { VENDOR_CATEGORIES, secondaryCategoriesError } from "@/lib/vendor-categories";
import {
  isRegionOf,
  normalizePhone,
  normalizeRegistrationNumber,
  vendorCountry,
} from "@/lib/vendor-countries";
import {
  BUSINESS_NAME_MAX,
  DESCRIPTION_MAX,
  SERVICE_AREA_MAX,
  SPECIALTY_MAX,
  needsRegistrationNumber,
} from "@/lib/vendor-profile";
import { eventTypeSchema } from "./event.schemas";

export { BUSINESS_NAME_MAX, DESCRIPTION_MAX };

const categoryValues = VENDOR_CATEGORIES.map(({ value }) => value) as [
  (typeof VENDOR_CATEGORIES)[number]["value"],
  ...(typeof VENDOR_CATEGORIES)[number]["value"][],
];

const businessName = z
  .string()
  .trim()
  .min(2, "Enter your business name")
  .max(BUSINESS_NAME_MAX, `Keep it under ${BUSINESS_NAME_MAX} characters`);
const businessKind = z.enum(["REGISTERED", "SOLE_TRADER"], "Choose how your business is set up");
const category = z.enum(categoryValues, "Choose what you do");
const country = z.string().refine((code) => vendorCountry(code) !== undefined, {
  message: "Attendly isn't open to vendors in this country yet",
});
const region = z.string().min(1, "Choose where you're based");
const description = z
  .string()
  .trim()
  .min(1, "Describe your business in a sentence or two")
  .max(DESCRIPTION_MAX, `Keep it under ${DESCRIPTION_MAX} characters`);
const eventTypes = z
  .array(eventTypeSchema)
  .min(1, "Choose at least one kind of event")
  .transform((types) => [...new Set(types)]);

// The region must be one of the country's (an unknown country has its own error)
function checkRegion(input: { country: string; region: string }, ctx: z.RefinementCtx) {
  if (vendorCountry(input.country) && !isRegionOf(input.country, input.region)) {
    ctx.addIssue({ code: "custom", path: ["region"], message: "Choose where you're based" });
  }
}

/**
 * POST /api/vendor (T-803): the first details of a business. The rest (contacts, secondary
 * categories, registration number...) comes in the profile editor (T-804)
 */
export const createVendorSchema = z
  .object({
    businessName,
    businessKind,
    category,
    country,
    region,
    description,
    eventTypes,
    acceptTerms: z.literal(true, "Accept the terms to continue"),
  })
  .superRefine(checkRegion);

export type CreateVendorInput = z.infer<typeof createVendorSchema>;

// Blank or missing clears the field
const clearableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((value) => value || null);

// "example.com" -> "https://example.com"; plain http is refused (docs/decisions/vendors.md)
const website = z
  .string()
  .trim()
  .max(200, "Keep it under 200 characters")
  .optional()
  .transform((value, ctx) => {
    if (!value) return null;
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
    let url: URL;
    try {
      url = new URL(withScheme);
    } catch {
      ctx.addIssue({ code: "custom", message: "Enter a web address, e.g. https://example.com" });
      return z.NEVER;
    }
    if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) {
      ctx.addIssue({
        code: "custom",
        message: "Use an https:// address, e.g. https://example.com",
      });
      return z.NEVER;
    }
    return url.href;
  });

// "@mama.t", "instagram.com/mama.t" or "mama.t" -> "mama.t"
const instagram = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx) => {
    if (!value) return null;
    const handle = value
      .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
      .replace(/^@/, "")
      .replace(/\/$/, "");
    if (!/^[A-Za-z0-9._]{1,30}$/.test(handle)) {
      ctx.addIssue({ code: "custom", message: "Enter your Instagram handle, e.g. @mamatkitchen" });
      return z.NEVER;
    }
    return handle;
  });

const contactEmail = z
  .union([z.email("Enter an email address").max(254), z.literal("")])
  .optional()
  .transform((value) => value?.toLowerCase() || null);

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || null);

/**
 * PUT /api/vendor/profile (T-804): every field of the profile editor, so anything blank or
 * missing is cleared. Phone numbers and the registration number are normalised against the
 * country; `acknowledgeReview` confirms a change that sends a verified profile back for review
 */
export const updateVendorProfileSchema = z
  .object({
    businessName,
    businessKind,
    registrationNumber: optionalText,
    slug: z.string().trim().toLowerCase(),
    category,
    secondaryCategories: z.array(category).default([]),
    specialty: clearableText(SPECIALTY_MAX),
    description,
    country,
    region,
    serviceArea: clearableText(SERVICE_AREA_MAX),
    priceBand: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)], "Choose a price band")
      .nullable()
      .default(null),
    eventTypes,
    phone: optionalText,
    whatsapp: optionalText,
    website,
    instagram,
    contactEmail,
    showPhonePublicly: z.boolean().default(false),
    acknowledgeReview: z.boolean().default(false),
  })
  .superRefine(checkRegion)
  .transform((input, ctx) => {
    const secondaryError = secondaryCategoriesError(input.category, input.secondaryCategories);
    if (secondaryError) {
      ctx.addIssue({ code: "custom", path: ["secondaryCategories"], message: secondaryError });
    }

    // Only a kind that has one keeps a registration number (a sole trader's is dropped)
    let registrationNumber: string | null = null;
    if (input.registrationNumber && needsRegistrationNumber(input)) {
      registrationNumber =
        normalizeRegistrationNumber(input.country, input.businessKind, input.registrationNumber) ??
        null;
      if (!registrationNumber) {
        const example = vendorCountry(input.country)?.businessKinds[input.businessKind]
          .registrationNumber?.example;
        ctx.addIssue({
          code: "custom",
          path: ["registrationNumber"],
          message: example
            ? `Enter the number as it's registered, e.g. ${example}`
            : "Check the number",
        });
      }
    }

    const phone = (field: "phone" | "whatsapp") => {
      const value = input[field];
      if (!value) return null;
      const normalized = normalizePhone(input.country, value);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Enter a phone number, e.g. 0801 234 5678 or +234 801 234 5678",
        });
      }
      return normalized ?? null;
    };
    const fields = { phone: phone("phone"), whatsapp: phone("whatsapp") };

    if (ctx.issues.length > 0) return z.NEVER;
    return { ...input, ...fields, registrationNumber };
  });

export type UpdateVendorProfileInput = z.infer<typeof updateVendorProfileSchema>;
