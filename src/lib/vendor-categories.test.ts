import { describe, expect, it } from "vitest";
import { $Enums } from "@prisma/client";
import {
  PRICE_BANDS,
  VENDOR_CATEGORIES,
  categoryFromSlug,
  categoryLabel,
  categorySlug,
  isPlaceableCategory,
  isPriceBand,
  isVendorCategory,
  secondaryCategoriesError,
} from "./vendor-categories";

describe("VENDOR_CATEGORIES", () => {
  it("lists every value of the Prisma enum, in the enum's order", () => {
    expect(VENDOR_CATEGORIES.map(({ value }) => value)).toEqual(
      Object.values($Enums.VendorCategory),
    );
  });

  it("has unique, URL-safe slugs and unique labels", () => {
    const slugs = VENDOR_CATEGORIES.map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
    expect(new Set(VENDOR_CATEGORIES.map(({ label }) => label)).size).toBe(slugs.length);
  });

  it("converts between values, labels and slugs", () => {
    expect(categoryLabel("DJ_MUSIC")).toBe("DJs & music");
    expect(categorySlug("DJ_MUSIC")).toBe("dj-music");
    expect(categoryFromSlug("dj-music")).toBe("DJ_MUSIC");
    expect(categoryFromSlug("DJ_MUSIC")).toBeUndefined();
    expect(categoryFromSlug("weddings")).toBeUndefined();
    expect(isVendorCategory("CATERING")).toBe(true);
    expect(isVendorCategory("catering")).toBe(false);
  });

  it("never sells placements in OTHER", () => {
    expect(isPlaceableCategory("OTHER")).toBe(false);
    expect(isPlaceableCategory("PHOTOGRAPHY")).toBe(true);
  });
});

describe("secondaryCategoriesError", () => {
  it("accepts up to two categories that differ from the primary and each other", () => {
    expect(secondaryCategoriesError("CATERING", [])).toBeUndefined();
    expect(secondaryCategoriesError("CATERING", ["CAKE_DESSERTS", "RENTALS"])).toBeUndefined();
  });

  it("refuses more than two, the primary again, or a repeat", () => {
    expect(
      secondaryCategoriesError("CATERING", ["CAKE_DESSERTS", "RENTALS", "VENUE"]),
    ).toBeDefined();
    expect(secondaryCategoriesError("CATERING", ["CATERING"])).toBeDefined();
    expect(secondaryCategoriesError("CATERING", ["RENTALS", "RENTALS"])).toBeDefined();
  });
});

describe("price bands", () => {
  it("are 1 to 4", () => {
    expect(PRICE_BANDS.map(({ band }) => band)).toEqual([1, 2, 3, 4]);
    expect(isPriceBand(0)).toBe(false);
    expect(isPriceBand(4)).toBe(true);
    expect(isPriceBand(5)).toBe(false);
  });
});
