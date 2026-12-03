/**
 * Vendor categories (T-801, docs/decisions/vendors.md): the label people see and the value in
 * URLs (/vendors?category=dj-music). In display order, which is also the order of dropdowns
 * and filters. Shared by server and client, so it doesn't import @prisma/client
 */

// Mirrors the VendorCategory enum in prisma/schema.prisma (checked by vendor-categories.test.ts)
export const VENDOR_CATEGORIES = [
  { value: "PHOTOGRAPHY", label: "Photography", slug: "photography" },
  { value: "VIDEOGRAPHY", label: "Videography", slug: "videography" },
  { value: "CATERING", label: "Catering", slug: "catering" },
  { value: "VENUE", label: "Venues", slug: "venues" },
  { value: "DJ_MUSIC", label: "DJs & music", slug: "dj-music" },
  { value: "LIVE_BAND", label: "Live bands", slug: "live-bands" },
  { value: "PLANNING", label: "Planning & coordination", slug: "planning" },
  { value: "DECOR_FLORALS", label: "Decor & florals", slug: "decor-florals" },
  { value: "CAKE_DESSERTS", label: "Cakes & desserts", slug: "cakes-desserts" },
  { value: "MAKEUP_HAIR", label: "Makeup & hair", slug: "makeup-hair" },
  { value: "ATTIRE_TAILORING", label: "Attire & tailoring", slug: "attire-tailoring" },
  { value: "ASO_EBI_FABRICS", label: "Aso ebi & fabrics", slug: "aso-ebi-fabrics" },
  { value: "TRANSPORT", label: "Transport", slug: "transport" },
  { value: "MC_HOST", label: "MCs & hosts", slug: "mc-hosts" },
  { value: "RENTALS", label: "Rentals", slug: "rentals" },
  { value: "SECURITY_USHERS", label: "Security & ushers", slug: "security-ushers" },
  { value: "OTHER", label: "Other", slug: "other" },
] as const;

export type VendorCategory = (typeof VENDOR_CATEGORIES)[number]["value"];

export const MAX_SECONDARY_CATEGORIES = 2;

export const isVendorCategory = (value: string): value is VendorCategory =>
  VENDOR_CATEGORIES.some((category) => category.value === value);

export const categoryLabel = (value: VendorCategory): string =>
  VENDOR_CATEGORIES.find((category) => category.value === value)?.label ?? value;

// The URL value for a category, and back; undefined for anything else (a stale or made-up link)
export const categorySlug = (value: VendorCategory): string =>
  VENDOR_CATEGORIES.find((category) => category.value === value)?.slug ?? value.toLowerCase();

export const categoryFromSlug = (slug: string): VendorCategory | undefined =>
  VENDOR_CATEGORIES.find((category) => category.slug === slug)?.value;

// Homepage tabs sell placements per category; a tab called "Other" sells nothing
export const isPlaceableCategory = (value: VendorCategory): boolean => value !== "OTHER";

// Secondary categories never repeat the primary or each other, and there are at most two
export function secondaryCategoriesError(
  primary: VendorCategory,
  secondary: readonly VendorCategory[],
): string | undefined {
  if (secondary.length > MAX_SECONDARY_CATEGORIES) {
    return `Pick up to ${MAX_SECONDARY_CATEGORIES} more categories`;
  }
  if (secondary.includes(primary)) return "Your main category is already included";
  if (new Set(secondary).size !== secondary.length) return "Pick each category once";
  return undefined;
}

// Price band 1-4, relative to the category (T-801): shown as the currency symbol repeated
export const PRICE_BANDS = [
  { band: 1, label: "Budget" },
  { band: 2, label: "Mid-range" },
  { band: 3, label: "Premium" },
  { band: 4, label: "Luxury" },
] as const;

export type PriceBand = (typeof PRICE_BANDS)[number]["band"];

export const isPriceBand = (value: number): value is PriceBand =>
  PRICE_BANDS.some(({ band }) => band === value);
