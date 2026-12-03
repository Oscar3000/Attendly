import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { VendorStatus } from "@prisma/client";
import type { OperatorRole } from "@/lib/operator-roles";
import { addMonths, monthKeyOf, monthRange } from "@/lib/placement-months";
import { prisma } from "@/server/db/client";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { endPlacement, grantPlacement } from "./actions";
import PlacementsPage from "./page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

const DAY = 86_400_000;
const thisMonth = () => monthKeyOf(new Date());

async function signIn(email: string, role?: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  return prisma.user.update({ where: { email }, data: role ? { role } : {} });
}

async function vendor(slug: string, status: VendorStatus = "PUBLISHED") {
  const user = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Vendor", email: `${slug}@example.com` },
  });
  const profile = await vendorRepo.create(user.id, {
    slug,
    businessName: `${slug} Ltd`,
    businessKind: "SOLE_TRADER",
    category: "CATERING",
    secondaryCategories: ["CAKE_DESSERTS"],
    description: "Good food.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, { status, publishedAt: new Date() }))!;
}

const grant = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    category: "CATERING",
    month: thisMonth(),
    ...fields,
  })) {
    form.set(key, value);
  }
  return grantPlacement({}, form);
};

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("granting a placement", () => {
  it("places the vendor in the category for the month, on the homepage at once, audited", async () => {
    const admin = await signIn("admin@example.com", "admin");
    const mama = await vendor("mama-t");

    expect(
      await grant({ slug: " https://attendly.ng/vendors/Mama-T ", note: "Launch partner" }),
    ).toEqual({
      granted: expect.stringContaining("mama-t Ltd"),
    });

    const placement = await prisma.vendorPlacement.findFirstOrThrow();
    expect(placement).toMatchObject({
      vendorId: mama.id,
      category: "CATERING",
      source: "MANUAL",
      createdByUserId: admin.id,
      ...monthRange(thisMonth()),
    });
    expect((await vendorRepo.listPlacedNow()).map(({ vendor }) => vendor.slug)).toEqual(["mama-t"]);
    expect(await prisma.operatorAction.findFirst()).toMatchObject({
      operatorId: admin.id,
      targetType: "PLACEMENT",
      targetId: placement.id,
      action: "placement.create",
      note: "Launch partner",
      metadata: expect.objectContaining({
        slug: "mama-t",
        category: "CATERING",
        month: thisMonth(),
      }),
    });
  });

  it("takes a secondary category, and a verified vendor not yet live", async () => {
    await signIn("admin@example.com", "admin");
    await vendor("mama-t", "VERIFIED");
    expect(
      await grant({ slug: "mama-t", category: "CAKE_DESSERTS", month: addMonths(thisMonth(), 1) }),
    ).toHaveProperty("granted");
  });

  it.each([
    ["an unknown vendor", { slug: "nobody" }, /No vendor/],
    [
      "a category that isn't the vendor's",
      { slug: "mama-t", category: "DJ_MUSIC" },
      /isn't one of the vendor's categories/,
    ],
    ["the Other category", { slug: "mama-t", category: "OTHER" }, /Choose a category/],
    [
      "a past month",
      { slug: "mama-t", month: addMonths(thisMonth(), -1) },
      /this month or one of the next/,
    ],
    [
      "a month too far ahead",
      { slug: "mama-t", month: addMonths(thisMonth(), 12) },
      /this month or one of the next/,
    ],
  ])("refuses %s", async (_case, fields, message) => {
    await signIn("admin@example.com", "admin");
    await vendor("mama-t");
    expect((await grant(fields)).error).toMatch(message);
    expect(await prisma.vendorPlacement.count()).toBe(0);
    expect(await prisma.operatorAction.count()).toBe(0);
  });

  it("refuses an unverified vendor, and a second placement in the same month and category", async () => {
    await signIn("admin@example.com", "admin");
    await vendor("draft", "DRAFT");
    expect((await grant({ slug: "draft" })).error).toMatch(/isn't verified/);

    await vendor("mama-t");
    // Two operators at once: the profile lock lets one through
    const results = await Promise.all([grant({ slug: "mama-t" }), grant({ slug: "mama-t" })]);
    expect(results.filter((result) => result.granted)).toHaveLength(1);
    expect(results.find((result) => result.error)?.error).toMatch(/already has a placement/);
    expect(await prisma.vendorPlacement.count()).toBe(1);
  });

  it("is refused to support, who can still read the page", async () => {
    await signIn("support@example.com", "support");
    await vendor("mama-t");

    expect(await digestOf(grant({ slug: "mama-t" }))).toContain("404");
    const html = renderToStaticMarkup(await PlacementsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Placements");
    expect(html).not.toContain("Grant a free month");
  });

  it("is a 404 for an ordinary account", async () => {
    await signIn("host@example.com");
    expect(await digestOf(PlacementsPage({ searchParams: Promise.resolve({}) }))).toContain("404");
  });
});

describe("ending a placement", () => {
  it("ends a running one now, keeping its row, and cancels an upcoming one, both audited", async () => {
    await signIn("owner@example.com", "owner");
    const mama = await vendor("mama-t");
    const now = Date.now();
    const running = await prisma.vendorPlacement.create({
      data: {
        vendorId: mama.id,
        category: "CATERING",
        source: "MANUAL",
        startsAt: new Date(now - DAY),
        endsAt: new Date(now + 20 * DAY),
      },
    });
    const upcoming = await prisma.vendorPlacement.create({
      data: {
        vendorId: mama.id,
        category: "CATERING",
        source: "MANUAL",
        startsAt: new Date(now + 30 * DAY),
        endsAt: new Date(now + 60 * DAY),
      },
    });

    await endPlacement(running.id);
    await endPlacement(upcoming.id);

    const ended = await prisma.vendorPlacement.findUniqueOrThrow({ where: { id: running.id } });
    expect(ended.endsAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(await prisma.vendorPlacement.count({ where: { id: upcoming.id } })).toBe(0);
    expect(await vendorRepo.listPlacedNow()).toEqual([]);
    expect(
      (await prisma.operatorAction.findMany({ orderBy: { createdAt: "asc" } })).map(
        ({ action }) => action,
      ),
    ).toEqual(["placement.end", "placement.cancel"]);
  });

  it("leaves one that's over alone", async () => {
    await signIn("admin@example.com", "admin");
    const mama = await vendor("mama-t");
    const over = await prisma.vendorPlacement.create({
      data: {
        vendorId: mama.id,
        category: "CATERING",
        source: "MANUAL",
        startsAt: new Date(Date.now() - 3 * DAY),
        endsAt: new Date(Date.now() - DAY),
      },
    });

    await endPlacement(over.id);

    expect(await prisma.vendorPlacement.findUniqueOrThrow({ where: { id: over.id } })).toEqual(
      over,
    );
    expect(await prisma.operatorAction.count()).toBe(0);
  });
});

describe("the placements page", () => {
  it("lists the month's placements, and what's on the homepage now", async () => {
    await signIn("admin@example.com", "admin");
    await vendor("mama-t");
    await grant({ slug: "mama-t" });
    await grant({ slug: "mama-t", category: "CAKE_DESSERTS", month: addMonths(thisMonth(), 1) });

    const html = renderToStaticMarkup(await PlacementsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("mama-t Ltd");
    expect(html).toContain("Showing now");
    expect(html).toContain("End now");
    expect(html).toMatch(/Catering <span[^>]*>1</);
    expect(html).not.toContain("Starts later");

    const next = renderToStaticMarkup(
      await PlacementsPage({ searchParams: Promise.resolve({ month: addMonths(thisMonth(), 1) }) }),
    );
    expect(next).toContain("Cakes &amp; desserts");
    expect(next).toContain("Starts later");
    expect(next).toContain("Cancel");
  });
});
