import { beforeEach, describe, expect, it } from "vitest";
import { Prisma, type VendorCategory } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { imageRepo } from "./image.repo";
import { VENDORS_PER_PAGE, vendorRepo, type VendorProfileInput } from "./vendor.repo";

const NOW = new Date("2027-03-15T12:00:00Z");
const MARCH = {
  startsAt: new Date("2027-03-01T00:00:00Z"),
  endsAt: new Date("2027-04-01T00:00:00Z"),
};

let users = 0;
// Users are truncated before each test; Better Auth isn't needed to own a profile
async function createUser(fields: Partial<Prisma.UserCreateInput> = {}) {
  users += 1;
  const user = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Vendor", email: `v${users}@example.com`, ...fields },
  });
  return user.id;
}

const caterer: VendorProfileInput = {
  slug: "mama-ts-kitchen",
  businessName: "Mama T's Kitchen",
  businessKind: "REGISTERED",
  registrationNumber: "RC1234567",
  category: "CATERING",
  secondaryCategories: ["CAKE_DESSERTS"],
  specialty: "Small-chops",
  description: "Jollof for five hundred.",
  country: "NG",
  region: "NG-LA",
  eventTypes: ["WEDDING", "BIRTHDAY"],
  termsVersion: "2026-12-03",
  termsAcceptedAt: new Date("2027-01-01T00:00:00Z"),
};

// A listed vendor, published at the given time (newest first in the directory)
async function published(
  slug: string,
  fields: Partial<VendorProfileInput> = {},
  publishedAt = NOW,
) {
  const profile = await vendorRepo.create(await createUser(), { ...caterer, slug, ...fields });
  return (await vendorRepo.update(profile.id, { status: "PUBLISHED", publishedAt }))!;
}

async function place(vendorId: string, category: VendorCategory, period = MARCH) {
  await prisma.vendorPlacement.create({
    data: { vendorId, category, source: "MANUAL", ...period },
  });
}

const slugs = (cards: { slug: string }[]) => cards.map((card) => card.slug);

describe("vendorRepo", () => {
  let ownerId = "";
  beforeEach(async () => {
    ownerId = await createUser();
  });

  it("creates a draft in the country's currency and reads it back", async () => {
    const profile = await vendorRepo.create(ownerId, caterer);

    expect(profile).toMatchObject({
      ...caterer,
      userId: ownerId,
      currency: "NGN",
      status: "DRAFT",
    });
    expect(await vendorRepo.findById(profile.id)).toEqual(profile);
    expect(await vendorRepo.getByUserId(ownerId)).toEqual(profile);
    expect(await vendorRepo.getByUserId("missing")).toBeUndefined();
  });

  it("allows one profile per account and one profile per slug", async () => {
    await vendorRepo.create(ownerId, caterer);

    await expect(vendorRepo.create(ownerId, { ...caterer, slug: "another" })).rejects.toMatchObject(
      { code: "P2002" },
    );
    await expect(vendorRepo.create(await createUser(), caterer)).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("refuses a country vendors can't list from", async () => {
    await expect(vendorRepo.create(ownerId, { ...caterer, country: "GH" })).rejects.toThrow(
      "can't list from GH",
    );
  });

  it("enforces the price band, secondary categories and placement rules in the database", async () => {
    const profile = await vendorRepo.create(ownerId, caterer);

    await expect(vendorRepo.update(profile.id, { priceBand: 5 })).rejects.toBeInstanceOf(
      Prisma.PrismaClientUnknownRequestError,
    );
    await expect(
      vendorRepo.update(profile.id, { secondaryCategories: ["CATERING"] }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
    await expect(
      vendorRepo.update(profile.id, { secondaryCategories: ["VENUE", "RENTALS", "TRANSPORT"] }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
    await expect(place(profile.id, "OTHER")).rejects.toBeInstanceOf(
      Prisma.PrismaClientUnknownRequestError,
    );
    await expect(
      place(profile.id, "CATERING", { startsAt: MARCH.endsAt, endsAt: MARCH.startsAt }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
  });

  it("updates fields, leaves undefined ones alone and clears nulls", async () => {
    const profile = await vendorRepo.create(ownerId, caterer);

    const updated = await vendorRepo.update(profile.id, {
      businessName: "Mama T",
      specialty: null,
      priceBand: 2,
      description: undefined,
    });

    expect(updated).toMatchObject({
      businessName: "Mama T",
      specialty: null,
      priceBand: 2,
      description: caterer.description,
    });
    expect(await vendorRepo.update("missing", { priceBand: 1 })).toBeUndefined();
  });

  describe("getBySlug", () => {
    it("shows an unpublished profile only to its owner and operators", async () => {
      const profile = await vendorRepo.create(ownerId, caterer);
      const stranger = { userId: await createUser(), isOperator: false };

      expect(await vendorRepo.getBySlug(caterer.slug)).toBeUndefined();
      expect(await vendorRepo.getBySlug(caterer.slug, stranger)).toBeUndefined();
      expect(
        await vendorRepo.getBySlug(caterer.slug, { userId: ownerId, isOperator: false }),
      ).toEqual(profile);
      expect(
        await vendorRepo.getBySlug(caterer.slug, { userId: stranger.userId, isOperator: true }),
      ).toEqual(profile);
      expect(
        await vendorRepo.getBySlug("missing", { userId: ownerId, isOperator: true }),
      ).toBeUndefined();
    });

    it("shows a published profile to everyone, unless its owner is banned", async () => {
      const profile = await published("listed");
      expect(await vendorRepo.getBySlug("listed")).toMatchObject({ id: profile.id });

      await prisma.user.update({ where: { id: profile.userId }, data: { banned: true } });
      expect(await vendorRepo.getBySlug("listed")).toBeUndefined();

      // A ban that has run out no longer hides it
      await prisma.user.update({
        where: { id: profile.userId },
        data: { banExpires: new Date(Date.now() - 1000) },
      });
      expect(await vendorRepo.getBySlug("listed")).toMatchObject({ id: profile.id });
    });

    it("lists accounts whose banned flag is null (older accounts)", async () => {
      const profile = await published("older");
      await prisma.user.update({ where: { id: profile.userId }, data: { banned: null } });

      expect(await vendorRepo.getBySlug("older")).toMatchObject({ id: profile.id });
    });
  });

  describe("list", () => {
    it("lists only published vendors, newest first, as cards without private fields", async () => {
      await published("older", {}, new Date("2027-01-01"));
      await published("newer", { phone: "+2348012345678", contactEmail: "a@b.com" });
      await vendorRepo.create(ownerId, { ...caterer, slug: "draft" });

      const result = await vendorRepo.list({}, 1, NOW);

      expect(slugs(result.vendors)).toEqual(["newer", "older"]);
      expect(result).toMatchObject({ total: 2, page: 1, pageCount: 1 });
      expect(result.vendors[0]).not.toHaveProperty("phone");
      expect(result.vendors[0]).not.toHaveProperty("contactEmail");
      expect(result.vendors[0]).toMatchObject({ sponsored: false, coverImageId: null });
    });

    it("filters by primary or secondary category, event type, country, region and text", async () => {
      await published("caterer");
      await published("photographer", {
        category: "PHOTOGRAPHY",
        secondaryCategories: ["VIDEOGRAPHY"],
        specialty: "Drone footage",
        description: "Weddings from above.",
        region: "NG-FC",
        eventTypes: ["CORPORATE"],
      });

      const list = async (filters: Parameters<typeof vendorRepo.list>[0]) =>
        slugs((await vendorRepo.list(filters, 1, NOW)).vendors);

      expect(await list({ category: "CATERING" })).toEqual(["caterer"]);
      expect(await list({ category: "VIDEOGRAPHY" })).toEqual(["photographer"]);
      expect(await list({ category: "CAKE_DESSERTS" })).toEqual(["caterer"]);
      expect(await list({ eventType: "CORPORATE" })).toEqual(["photographer"]);
      expect(await list({ region: "NG-LA" })).toEqual(["caterer"]);
      expect(await list({ country: "NG", q: "  drone " })).toEqual(["photographer"]);
      expect(await list({ q: "JOLLOF" })).toEqual(["caterer"]);
      expect(await list({ q: "   " })).toHaveLength(2);
      expect(await list({ country: "GH" })).toEqual([]);
    });

    it("puts vendors placed in the filtered category first, across pages", async () => {
      // 12 others, newest first: other-12 ... other-1; 2 placed, published longest ago
      for (let i = 1; i <= 12; i++) {
        await published(`other-${i}`, {}, new Date(Date.UTC(2027, 1, i)));
      }
      const placedOld = await published("placed-old", {}, new Date("2026-01-01"));
      const placedNew = await published("placed-new", {}, new Date("2026-06-01"));
      await place(placedOld.id, "CATERING");
      await place(placedNew.id, "CATERING");
      // Overlapping placements count once; one in another category or an expired one doesn't count
      await place(placedNew.id, "CATERING");
      const elsewhere = await published("placed-elsewhere", {}, new Date("2025-01-01"));
      await place(elsewhere.id, "CAKE_DESSERTS");
      const expired = await published("expired", {}, new Date("2025-01-02"));
      await place(expired.id, "CATERING", {
        startsAt: new Date("2027-02-01"),
        endsAt: MARCH.startsAt,
      });

      const first = await vendorRepo.list({ category: "CATERING" }, 1, NOW);
      expect(first).toMatchObject({ total: 16, pageCount: 2 });
      expect(slugs(first.vendors)).toEqual([
        "placed-new",
        "placed-old",
        ...Array.from({ length: 8 }, (_, i) => `other-${12 - i}`),
      ]);
      expect(first.vendors.map((card) => card.sponsored)).toEqual([
        true,
        true,
        ...Array<boolean>(8).fill(false),
      ]);

      const second = await vendorRepo.list({ category: "CATERING" }, 2, NOW);
      expect(slugs(second.vendors)).toEqual([
        "other-4",
        "other-3",
        "other-2",
        "other-1",
        "expired",
        "placed-elsewhere",
      ]);

      // Without a category nobody is sponsored
      const unfiltered = await vendorRepo.list({}, 1, NOW);
      expect(unfiltered.vendors.every((card) => !card.sponsored)).toBe(true);
      expect(unfiltered.vendors).toHaveLength(VENDORS_PER_PAGE);
    });

    it("clamps the page and uses the lowest-position image as the cover", async () => {
      const profile = await published("with-images");
      const image = { bytes: Buffer.from("x"), contentType: "image/webp" };
      await prisma.vendorImage.create({ data: { vendorId: profile.id, position: 2, ...image } });
      const cover = await prisma.vendorImage.create({
        data: { vendorId: profile.id, position: 0, ...image },
      });

      const result = await vendorRepo.list({}, 9, NOW);

      expect(result.page).toBe(1);
      expect(result.vendors[0]?.coverImageId).toBe(cover.id);
      expect(await imageRepo.findById(cover.id)).toEqual(image);
    });
  });

  describe("listPlacedNow", () => {
    it("returns listed vendors with an active placement, once per category", async () => {
      const both = await published("both");
      await place(both.id, "CATERING");
      await place(both.id, "CATERING");
      await place(both.id, "CAKE_DESSERTS");
      const future = await published("future");
      await place(future.id, "CATERING", {
        startsAt: MARCH.endsAt,
        endsAt: new Date("2027-05-01"),
      });
      const unpublished = await vendorRepo.create(ownerId, { ...caterer, slug: "unpublished" });
      await place(unpublished.id, "CATERING");
      const banned = await published("banned");
      await place(banned.id, "CATERING");
      await prisma.user.update({ where: { id: banned.userId }, data: { banned: true } });

      const all = await vendorRepo.listPlacedNow(undefined, NOW);
      expect(all.map(({ category, vendor }) => `${category}:${vendor.slug}`).sort()).toEqual([
        "CAKE_DESSERTS:both",
        "CATERING:both",
      ]);
      expect(all.every(({ vendor }) => vendor.sponsored)).toBe(true);

      const catering = await vendorRepo.listPlacedNow("CATERING", NOW);
      expect(catering.map(({ vendor }) => vendor.slug)).toEqual(["both"]);
      expect(await vendorRepo.listPlacedNow("PHOTOGRAPHY", NOW)).toEqual([]);
    });
  });

  it("is deleted with its account, along with its images, documents and placements", async () => {
    const profile = await published("gone");
    const bytes = { bytes: Buffer.from("x"), contentType: "image/webp" };
    await prisma.vendorImage.create({ data: { vendorId: profile.id, ...bytes } });
    await prisma.vendorDocument.create({
      data: { vendorId: profile.id, kind: "CAC_CERTIFICATE", ...bytes },
    });
    await place(profile.id, "CATERING");

    await prisma.user.delete({ where: { id: profile.userId } });

    expect(await vendorRepo.findById(profile.id)).toBeUndefined();
    expect(await prisma.vendorImage.count()).toBe(0);
    expect(await prisma.vendorDocument.count()).toBe(0);
    expect(await prisma.vendorPlacement.count()).toBe(0);
  });

  it("keeps the profile when the operator who verified it is deleted", async () => {
    const operatorId = await createUser({ role: "admin" });
    const profile = await vendorRepo.create(ownerId, caterer);
    await vendorRepo.update(profile.id, {
      status: "VERIFIED",
      verifiedAt: NOW,
      verifiedByUserId: operatorId,
    });

    await prisma.user.delete({ where: { id: operatorId } });

    expect(await vendorRepo.findById(profile.id)).toMatchObject({
      status: "VERIFIED",
      verifiedByUserId: null,
    });
  });
});
