import { describe, expect, it } from "vitest";
import {
  DEFAULT_VENDOR_COUNTRY,
  VENDOR_COUNTRIES,
  countryName,
  isRegionOf,
  normalizePhone,
  normalizeRegistrationNumber,
  regionName,
  requiredDocuments,
  vendorCountry,
} from "./vendor-countries";

describe("VENDOR_COUNTRIES", () => {
  it("opens Nigeria first, in naira", () => {
    expect(VENDOR_COUNTRIES[0]?.code).toBe("NG");
    expect(DEFAULT_VENDOR_COUNTRY).toBe("NG");
    expect(vendorCountry("NG")).toMatchObject({ currency: "NGN", currencySymbol: "₦" });
    expect(vendorCountry("GH")).toBeUndefined();
    expect(countryName("NG")).toBe("Nigeria");
  });

  it("lists Nigeria's 36 states and the FCT as unique ISO 3166-2 codes", () => {
    const regions = vendorCountry("NG")!.regions;
    expect(regions).toHaveLength(37);
    expect(new Set(regions.map(({ code }) => code)).size).toBe(37);
    for (const { code } of regions) expect(code).toMatch(/^NG-[A-Z]{2}$/);
  });

  it("gives every country a region list and documents for both business kinds", () => {
    for (const country of VENDOR_COUNTRIES) {
      expect(country.regions.length).toBeGreaterThan(0);
      expect(country.businessKinds.REGISTERED.documents.length).toBeGreaterThan(0);
      expect(country.businessKinds.SOLE_TRADER.documents.length).toBeGreaterThan(0);
    }
  });

  it("checks regions against the country", () => {
    expect(isRegionOf("NG", "NG-LA")).toBe(true);
    expect(isRegionOf("NG", "Lagos")).toBe(false);
    expect(isRegionOf("GH", "NG-LA")).toBe(false);
    expect(regionName("NG", "NG-FC")).toBe("Federal Capital Territory");
  });

  it("requires a CAC certificate from a registered business, ID and selfie from a sole trader", () => {
    expect(requiredDocuments("NG", "REGISTERED").map(({ kind }) => kind)).toEqual([
      "CAC_CERTIFICATE",
    ]);
    expect(requiredDocuments("NG", "SOLE_TRADER").map(({ kind }) => kind)).toEqual([
      "GOVERNMENT_ID",
      "SELFIE",
    ]);
    expect(requiredDocuments("GH", "REGISTERED")).toEqual([]);
  });
});

describe("normalizeRegistrationNumber", () => {
  it("uppercases and removes spaces from RC, BN and IT numbers", () => {
    expect(normalizeRegistrationNumber("NG", "REGISTERED", " rc 1234567 ")).toBe("RC1234567");
    expect(normalizeRegistrationNumber("NG", "REGISTERED", "BN-3456789")).toBe("BN3456789");
    expect(normalizeRegistrationNumber("NG", "REGISTERED", "IT 12345")).toBe("IT12345");
  });

  it("refuses anything else, and sole traders have none", () => {
    expect(normalizeRegistrationNumber("NG", "REGISTERED", "1234567")).toBeUndefined();
    expect(normalizeRegistrationNumber("NG", "REGISTERED", "RC")).toBeUndefined();
    expect(normalizeRegistrationNumber("NG", "REGISTERED", "RC123456789")).toBeUndefined();
    expect(normalizeRegistrationNumber("NG", "SOLE_TRADER", "RC1234567")).toBeUndefined();
    expect(normalizeRegistrationNumber("GH", "REGISTERED", "RC1234567")).toBeUndefined();
  });
});

describe("normalizePhone", () => {
  it("turns a Nigerian local number into E.164", () => {
    expect(normalizePhone("NG", "0801 234 5678")).toBe("+2348012345678");
    expect(normalizePhone("NG", "(0801) 234-5678")).toBe("+2348012345678");
  });

  it("keeps international numbers", () => {
    expect(normalizePhone("NG", "+234 801 234 5678")).toBe("+2348012345678");
    expect(normalizePhone("NG", "00447700900123")).toBe("+447700900123");
  });

  it("refuses what can't be a phone number", () => {
    expect(normalizePhone("NG", "8012345678")).toBeUndefined();
    expect(normalizePhone("NG", "+0123456789")).toBeUndefined();
    expect(normalizePhone("NG", "call me")).toBeUndefined();
    expect(normalizePhone("GH", "0201234567")).toBeUndefined();
  });
});
