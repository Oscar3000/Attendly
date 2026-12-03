import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { excerptOf, vendorRepo, type VendorProfileInput } from "@/server/repositories/vendor.repo";
import * as api from "../api/vendors/route";
import sitemap from "../sitemap";
import robots from "../robots";
import VendorDirectoryPage, { generateMetadata } from "./page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));

beforeEach(() => {
  browser.cookie = "";
});

let users = 0;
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
  description: "Jollof, small chops and grills for weddings and birthdays across Lagos.",
  country: "NG",
  region: "NG-LA",
  eventTypes: ["WEDDING", "BIRTHDAY"],
  phone: "+2348012345678",
  contactEmail: "secret@mamat.ng",
  termsVersion: "test",
  termsAcceptedAt: new Date(),
};

async function vendor(
  slug: string,
  fields: Partial<VendorProfileInput> = {},
  status = "PUBLISHED" as const,
  publishedAt = new Date(),
) {
  const profile = await vendorRepo.create(await createUser(), { ...caterer, slug, ...fields });
  return (await vendorRepo.update(profile.id, { status, publishedAt }))!;
}

const render = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await VendorDirectoryPage({ searchParams: Promise.resolve(params) }));

describe("/vendors", () => {
  it("lists published vendors as cards, newest first, and nothing private", async () => {
    await vendor("older", { businessName: "Older Kitchen" }, "PUBLISHED", new Date("2026-01-01"));
    await vendor("newer", { businessName: "Newer Kitchen", priceBand: 2 });
    const draft = await vendorRepo.create(await createUser(), {
      ...caterer,
      slug: "draft",
      businessName: "Draft Kitchen",
    });
    await vendorRepo.update(draft.id, { status: "VERIFIED" });

    const html = await render();

    expect(html.indexOf("Newer Kitchen")).toBeLessThan(html.indexOf("Older Kitchen"));
    expect(html).not.toContain("Draft Kitchen");
    expect(html).toContain('href="/vendors/newer"');
    expect(html).toContain("Catering · Lagos");
    expect(html).toContain("₦₦");
    expect(html).toContain("Verified by Attendly");
    expect(html).toContain("2 vendors");
    for (const secret of ["+2348012345678", "secret@mamat.ng", "RC1234567"]) {
      expect(html).not.toContain(secret);
    }
  });

  it("filters from the URL: category (primary or secondary), state, event type and text", async () => {
    await vendor("lagos-caterer", { businessName: "Lagos Caterer" });
    await vendor("abuja-baker", {
      businessName: "Abuja Baker",
      category: "CAKE_DESSERTS",
      secondaryCategories: ["CATERING"],
      region: "NG-FC",
      eventTypes: ["CORPORATE"],
      specialty: "Wedding cakes",
    });

    expect(await render({ category: "cakes-desserts" })).not.toContain("Lagos Caterer");
    const catering = await render({ category: "catering" });
    expect(catering).toContain("Lagos Caterer");
    expect(catering).toContain("Abuja Baker");
    expect(await render({ region: "NG-FC" })).not.toContain("Lagos Caterer");
    expect(await render({ eventType: "corporate" })).not.toContain("Lagos Caterer");
    const search = await render({ q: "wedding cakes" });
    expect(search).toContain("Abuja Baker");
    expect(search).not.toContain("Lagos Caterer");
    // The heading says what's shown
    expect(await render({ category: "catering", region: "NG-FC" })).toContain(
      "Catering vendors in Federal Capital Territory",
    );
  });

  it("puts vendors placed in the category first, labelled, and only there", async () => {
    await vendor("newest", { businessName: "Newest Kitchen" });
    const placed = await vendor(
      "placed",
      { businessName: "Placed Kitchen" },
      "PUBLISHED",
      new Date("2026-01-01"),
    );
    const now = new Date();
    await prisma.vendorPlacement.create({
      data: {
        vendorId: placed.id,
        category: "CATERING",
        source: "MANUAL",
        startsAt: new Date(now.getTime() - 86_400_000),
        endsAt: new Date(now.getTime() + 86_400_000),
      },
    });

    const inCategory = await render({ category: "catering" });
    expect(inCategory.indexOf("Placed Kitchen")).toBeLessThan(inCategory.indexOf("Newest Kitchen"));
    expect(inCategory).toContain("Sponsored");
    const all = await render();
    expect(all.indexOf("Newest Kitchen")).toBeLessThan(all.indexOf("Placed Kitchen"));
    expect(all).not.toContain(">Sponsored<");
  });

  it("pages ten at a time, with links that keep the filters", async () => {
    for (let n = 0; n < 11; n++) await vendor(`v${n}`, { businessName: `Vendor ${n}` });

    const first = await render({ category: "catering" });
    expect(first).toContain("Page 1 of 2");
    expect(first).toContain('href="/vendors?category=catering&amp;page=2"');
    expect(first).not.toContain("Become a vendor");
    const second = await render({ category: "catering", page: "2" });
    expect(second).toContain('href="/vendors?category=catering"');
    // The list-your-business card closes the last page
    expect(second).toContain("Become a vendor");
  });

  it("invites the first vendor when there are none, and clears a search with no results", async () => {
    expect(await render()).toContain("No vendors yet");
    expect(await render({ category: "catering", region: "NG-KN" })).toContain(
      "No catering vendors in Kano yet",
    );
    expect(await render({ region: "NG-KN" })).toContain('href="/dashboard/vendor/new"');

    const search = await render({ category: "catering", q: "zzz" });
    expect(search).toContain("No vendors match “zzz”");
    expect(search).toContain('href="/vendors?category=catering"');
  });

  it("hides a banned owner's listing", async () => {
    const profile = await vendor("banned", { businessName: "Banned Kitchen" });
    await prisma.user.update({ where: { id: profile.userId }, data: { banned: true } });
    expect(await render()).not.toContain("Banned Kitchen");
  });

  it("is indexable, except a text search's results", async () => {
    const meta = (params: Record<string, string>) =>
      generateMetadata({ searchParams: Promise.resolve(params) });
    expect(await meta({ category: "catering", region: "NG-LA" })).toMatchObject({
      title: "Catering vendors in Lagos · Attendly",
      robots: { index: true, follow: true },
      alternates: { canonical: "/vendors?category=catering&region=NG-LA" },
    });
    expect((await meta({ q: "jollof" })).robots).toEqual({ index: false, follow: true });
  });
});

describe("GET /api/vendors", () => {
  it("returns the same cards as the page, publicly, without private fields", async () => {
    await vendor("listed", { businessName: "Listed Kitchen" });
    await vendor("abuja", { businessName: "Abuja Kitchen", region: "NG-FC" });

    const response = await api.GET(
      new NextRequest("http://localhost/api/vendors?region=NG-LA"),
      undefined,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { vendors: Record<string, unknown>[]; total: number };
    expect(body.total).toBe(1);
    expect(body.vendors[0]).toMatchObject({
      slug: "listed",
      coverImageUrl: null,
      sponsored: false,
    });
    const text = JSON.stringify(body);
    for (const secret of ["+2348012345678", "secret@mamat.ng", "RC1234567", "userId"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("sitemap and robots", () => {
  it("lists the directory and every listed vendor, and nothing private", async () => {
    await vendor("listed");
    const hidden = await vendorRepo.create(await createUser(), { ...caterer, slug: "hidden" });
    await vendorRepo.update(hidden.id, { status: "VERIFIED" });

    const urls = (await sitemap()).map(({ url }) => new URL(url).pathname);

    expect(urls).toEqual(expect.arrayContaining(["/", "/vendors", "/vendors/listed", "/privacy"]));
    expect(urls).not.toContain("/vendors/hidden");
    expect(urls.some((url) => url.startsWith("/e/") || url.startsWith("/dashboard"))).toBe(false);
  });

  it("points crawlers at the sitemap and away from private paths", () => {
    const rules = robots();
    expect(rules.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(rules.rules).toMatchObject({
      allow: "/",
      disallow: expect.arrayContaining(["/dashboard", "/e/"]),
    });
  });
});

describe("excerptOf", () => {
  it("keeps short descriptions and cuts long ones at a word", () => {
    expect(excerptOf("  Jollof\n for   five hundred. ")).toBe("Jollof for five hundred.");
    const long = `${"word ".repeat(40)}end`;
    const excerpt = excerptOf(long);
    expect(excerpt.length).toBeLessThanOrEqual(141);
    expect(excerpt).toMatch(/word…$/);
  });
});
