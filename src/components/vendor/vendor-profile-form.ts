/**
 * The profile editor's form values (T-804), shared by its server page and the client form
 */
import type { VendorProfileForm } from "@/store/vendorApi";

// The text fields a saved profile may leave empty (null)
type OptionalText =
  | "registrationNumber"
  | "specialty"
  | "serviceArea"
  | "phone"
  | "whatsapp"
  | "website"
  | "instagram"
  | "contactEmail";

type SavedProfile = Omit<VendorProfileForm, OptionalText | "priceBand"> & {
  [K in OptionalText]: string | null;
} & { priceBand: number | null };

// A saved profile as the form holds it: null becomes "" so every input stays controlled
export function vendorProfileForm(profile: SavedProfile): VendorProfileForm {
  const text = (value: string | null) => value ?? "";
  const band = profile.priceBand;
  return {
    businessName: profile.businessName,
    businessKind: profile.businessKind,
    registrationNumber: text(profile.registrationNumber),
    slug: profile.slug,
    category: profile.category,
    secondaryCategories: profile.secondaryCategories,
    specialty: text(profile.specialty),
    description: profile.description,
    country: profile.country,
    region: profile.region,
    serviceArea: text(profile.serviceArea),
    priceBand: band === 1 || band === 2 || band === 3 || band === 4 ? band : null,
    eventTypes: profile.eventTypes,
    phone: text(profile.phone),
    whatsapp: text(profile.whatsapp),
    website: text(profile.website),
    instagram: text(profile.instagram),
    contactEmail: text(profile.contactEmail),
    showPhonePublicly: profile.showPhonePublicly,
  };
}
