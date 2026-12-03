/**
 * Countries vendors can list from (T-801, docs/decisions/vendors.md). A country is open to
 * vendors once its entry is here: currency, regions and the documents an operator checks.
 * Adding one needs the compliance adviser's sign-off on its document rules, not a migration
 *
 * Shared by server and client, so it doesn't import @prisma/client
 */

export type VendorBusinessKind = "REGISTERED" | "SOLE_TRADER";
export type VendorDocumentKind = "CAC_CERTIFICATE" | "GOVERNMENT_ID" | "SELFIE" | "OTHER";

export interface RequiredDocument {
  kind: Exclude<VendorDocumentKind, "OTHER">;
  label: string;
  // What counts, in the vendor's words
  hint: string;
}

export interface BusinessKindRules {
  label: string;
  // REGISTERED only: the number the operator checks against the registry
  registrationNumber?: { label: string; example: string; pattern: RegExp };
  // One document of each kind; OTHER documents can be added but never satisfy one
  documents: RequiredDocument[];
}

export interface VendorCountry {
  // ISO 3166-1 alpha-2
  code: string;
  // ISO 4217, and the symbol a price band repeats
  currency: string;
  currencySymbol: string;
  // The country calling code, for turning local phone numbers into E.164
  callingCode: string;
  // What a region is called on the form, e.g. "State"
  regionLabel: string;
  // The IANA time zone a vendor's bookings default to (T-810)
  timeZone: string;
  // ISO 3166-2 codes, in the order of the dropdown
  regions: { code: string; name: string }[];
  businessKinds: Record<VendorBusinessKind, BusinessKindRules>;
}

const NIGERIA: VendorCountry = {
  code: "NG",
  currency: "NGN",
  currencySymbol: "₦",
  callingCode: "234",
  regionLabel: "State",
  timeZone: "Africa/Lagos",
  regions: [
    { code: "NG-AB", name: "Abia" },
    { code: "NG-AD", name: "Adamawa" },
    { code: "NG-AK", name: "Akwa Ibom" },
    { code: "NG-AN", name: "Anambra" },
    { code: "NG-BA", name: "Bauchi" },
    { code: "NG-BY", name: "Bayelsa" },
    { code: "NG-BE", name: "Benue" },
    { code: "NG-BO", name: "Borno" },
    { code: "NG-CR", name: "Cross River" },
    { code: "NG-DE", name: "Delta" },
    { code: "NG-EB", name: "Ebonyi" },
    { code: "NG-ED", name: "Edo" },
    { code: "NG-EK", name: "Ekiti" },
    { code: "NG-EN", name: "Enugu" },
    { code: "NG-FC", name: "Federal Capital Territory" },
    { code: "NG-GO", name: "Gombe" },
    { code: "NG-IM", name: "Imo" },
    { code: "NG-JI", name: "Jigawa" },
    { code: "NG-KD", name: "Kaduna" },
    { code: "NG-KN", name: "Kano" },
    { code: "NG-KT", name: "Katsina" },
    { code: "NG-KE", name: "Kebbi" },
    { code: "NG-KO", name: "Kogi" },
    { code: "NG-KW", name: "Kwara" },
    { code: "NG-LA", name: "Lagos" },
    { code: "NG-NA", name: "Nasarawa" },
    { code: "NG-NI", name: "Niger" },
    { code: "NG-OG", name: "Ogun" },
    { code: "NG-ON", name: "Ondo" },
    { code: "NG-OS", name: "Osun" },
    { code: "NG-OY", name: "Oyo" },
    { code: "NG-PL", name: "Plateau" },
    { code: "NG-RI", name: "Rivers" },
    { code: "NG-SO", name: "Sokoto" },
    { code: "NG-TA", name: "Taraba" },
    { code: "NG-YO", name: "Yobe" },
    { code: "NG-ZA", name: "Zamfara" },
  ],
  businessKinds: {
    REGISTERED: {
      label: "Registered business",
      registrationNumber: {
        label: "CAC registration number",
        example: "RC 1234567",
        // RC: company, BN: business name, IT: incorporated trustees (after normalising)
        pattern: /^(RC|BN|IT)\d{1,8}$/,
      },
      documents: [
        {
          kind: "CAC_CERTIFICATE",
          label: "CAC certificate",
          hint: "Your certificate of registration or a CAC status report",
        },
      ],
    },
    // Pending the compliance adviser (docs/decisions/vendors.md)
    SOLE_TRADER: {
      label: "Sole trader",
      documents: [
        {
          kind: "GOVERNMENT_ID",
          label: "Government ID",
          hint: "NIN slip, driver's licence, international passport or voter's card",
        },
        {
          kind: "SELFIE",
          label: "Selfie with your ID",
          hint: "A clear photo of your face, holding the same ID",
        },
      ],
    },
  },
};

// In dropdown order: Nigeria first
export const VENDOR_COUNTRIES: readonly VendorCountry[] = [NIGERIA];

export const DEFAULT_VENDOR_COUNTRY = NIGERIA.code;

export const vendorCountry = (code: string): VendorCountry | undefined =>
  VENDOR_COUNTRIES.find((country) => country.code === code);

// "Nigeria" for NG, from the runtime's region names rather than a hard-coded list
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (code: string): string => {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
};

export const isRegionOf = (countryCode: string, region: string): boolean =>
  vendorCountry(countryCode)?.regions.some(({ code }) => code === region) ?? false;

export const regionName = (countryCode: string, region: string): string =>
  vendorCountry(countryCode)?.regions.find(({ code }) => code === region)?.name ?? region;

// The documents a business of this kind in this country must provide; [] for an unknown country
export const requiredDocuments = (
  countryCode: string,
  kind: VendorBusinessKind,
): RequiredDocument[] => vendorCountry(countryCode)?.businessKinds[kind].documents ?? [];

/**
 * " rc 1234567 " -> "RC1234567". Undefined when the country takes no registration number for
 * this business kind or the input doesn't match its pattern
 */
export function normalizeRegistrationNumber(
  countryCode: string,
  kind: VendorBusinessKind,
  input: string,
): string | undefined {
  const rules = vendorCountry(countryCode)?.businessKinds[kind].registrationNumber;
  if (!rules) return undefined;
  const normalized = input.replace(/[\s.-]/g, "").toUpperCase();
  return rules.pattern.test(normalized) ? normalized : undefined;
}

const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * A phone number in E.164: "0801 234 5678" in Nigeria -> "+2348012345678". International input
 * ("+234 801...", "00234 801...") is kept as is; undefined when it can't be a phone number
 */
export function normalizePhone(countryCode: string, input: string): string | undefined {
  const compact = input.replace(/[\s().-]/g, "");
  let candidate: string;
  if (compact.startsWith("+")) candidate = compact;
  else if (compact.startsWith("00")) candidate = `+${compact.slice(2)}`;
  else {
    const callingCode = vendorCountry(countryCode)?.callingCode;
    if (!callingCode || !compact.startsWith("0")) return undefined;
    candidate = `+${callingCode}${compact.slice(1)}`;
  }
  return E164.test(candidate) ? candidate : undefined;
}
