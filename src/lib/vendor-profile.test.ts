import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, isReservedSlug } from "./reserved-slugs";
import { slugify } from "./slug";
import {
  DESCRIPTION_PUBLISH_MIN,
  canPublish,
  changeNeedsReview,
  changedReviewedFields,
  isProfileComplete,
  needsRegistrationNumber,
  publishGaps,
  slugError,
  type ReviewedFields,
} from "./vendor-profile";

describe("reserved slugs", () => {
  it("covers the pages beside /vendors/[slug] and /e/[slug]", () => {
    for (const word of ["new", "vendors", "api", "edit", "dashboard"]) {
      expect(isReservedSlug(word)).toBe(true);
    }
    expect(isReservedSlug("mama-t-s-kitchen")).toBe(false);
  });

  it("holds only words a slug could be", () => {
    for (const word of RESERVED_SLUGS) expect(slugify(word)).toBe(word);
  });
});

describe("slugError", () => {
  it("accepts what slugify makes", () => {
    expect(slugError("mama-t-s-kitchen")).toBeUndefined();
    expect(slugError("lumen-studios-2")).toBeUndefined();
  });

  it("refuses short, long, malformed and reserved slugs", () => {
    expect(slugError("ab")).toMatch(/3 to 60/);
    expect(slugError("a".repeat(61))).toMatch(/3 to 60/);
    for (const slug of ["Mama-T", "mama--t", "-mama", "mama-", "mama t", "mama_t"]) {
      expect(slugError(slug), slug).toMatch(/lowercase/);
    }
    expect(slugError("vendors")).toMatch(/reserved/);
  });
});

const contactless = {
  description: "x".repeat(DESCRIPTION_PUBLISH_MIN),
  phone: null,
  whatsapp: null,
  website: null,
  instagram: null,
};

describe("publishGaps", () => {
  it("asks for a description, a photo and a contact", () => {
    expect(publishGaps({ ...contactless, description: "Short" }, 0)).toEqual([
      "description",
      "image",
      "contact",
    ]);
  });

  it("counts any one contact method", () => {
    for (const field of ["phone", "whatsapp", "website", "instagram"] as const) {
      expect(publishGaps({ ...contactless, [field]: "x" }, 1)).toEqual([]);
    }
  });

  it("doesn't count spaces towards the description", () => {
    const padded = ` ${"x".repeat(DESCRIPTION_PUBLISH_MIN - 1)}   `;
    expect(publishGaps({ ...contactless, description: padded, instagram: "x" }, 1)).toEqual([
      "description",
    ]);
  });
});

const verified: ReviewedFields = {
  businessName: "Mama T's Kitchen",
  businessKind: "REGISTERED",
  registrationNumber: "RC1234567",
  country: "NG",
};

describe("changeNeedsReview", () => {
  it("sends a verified or live profile back when a reviewed field changes", () => {
    for (const change of [
      { businessName: "Mama T Catering" },
      { registrationNumber: "RC7654321" },
      { businessKind: "SOLE_TRADER" as const, registrationNumber: null },
    ]) {
      expect(changeNeedsReview("VERIFIED", verified, { ...verified, ...change })).toBe(true);
      expect(changeNeedsReview("PUBLISHED", verified, { ...verified, ...change })).toBe(true);
    }
    expect(
      changedReviewedFields(verified, {
        ...verified,
        businessKind: "SOLE_TRADER",
        registrationNumber: null,
      }),
    ).toEqual(["businessKind", "registrationNumber"]);
  });

  it("leaves profiles that aren't verified yet, and unchanged ones, alone", () => {
    const renamed = { ...verified, businessName: "Mama T Catering" };
    for (const status of ["DRAFT", "PENDING_REVIEW", "REJECTED", "SUSPENDED"] as const) {
      expect(changeNeedsReview(status, verified, renamed)).toBe(false);
    }
    expect(changeNeedsReview("PUBLISHED", verified, { ...verified })).toBe(false);
  });
});

describe("canPublish", () => {
  it("is offered once verified", () => {
    expect(canPublish("VERIFIED")).toBe(true);
    expect(canPublish("PUBLISHED")).toBe(true);
    for (const status of ["DRAFT", "PENDING_REVIEW", "REJECTED", "SUSPENDED"] as const) {
      expect(canPublish(status)).toBe(false);
    }
  });
});

describe("isProfileComplete", () => {
  const ready = { ...contactless, ...verified, whatsapp: "+2348012345678" };

  it("needs what publishing needs, plus a registered business's number", () => {
    expect(isProfileComplete(ready, 1)).toBe(true);
    expect(isProfileComplete(ready, 0)).toBe(false);
    expect(isProfileComplete({ ...ready, registrationNumber: null }, 1)).toBe(false);
    expect(
      isProfileComplete({ ...ready, businessKind: "SOLE_TRADER", registrationNumber: null }, 1),
    ).toBe(true);
  });

  it("asks a registered Nigerian business for its number, and nobody else", () => {
    expect(needsRegistrationNumber({ country: "NG", businessKind: "REGISTERED" })).toBe(true);
    expect(needsRegistrationNumber({ country: "NG", businessKind: "SOLE_TRADER" })).toBe(false);
    expect(needsRegistrationNumber({ country: "GH", businessKind: "REGISTERED" })).toBe(false);
  });
});
