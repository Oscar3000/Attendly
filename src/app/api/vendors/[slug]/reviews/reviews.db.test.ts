import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { EventVendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { eventRepo } from "@/server/repositories/event.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { vendorReviewRepo } from "@/server/repositories/vendor-review.repo";
import { perAuthorLimiter } from "@/server/vendors/vendor-reviews";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../../tests/helpers/auth";
import * as reviews from "./route";
import VendorPage from "../../../../vendors/[slug]/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

const DAY = 24 * 60 * 60 * 1000;
let accounts = 0;

// A signed-in account (the current browser's), with a verified email unless told otherwise
async function signIn(name = "Ngozi Adeyemi", verified = true) {
  accounts += 1;
  const email = `person${accounts}@example.com`;
  browser.cookie = await sessionCookieFor(email);
  return prisma.user.update({ where: { email }, data: { name, emailVerified: verified } });
}

// A vendor owned by a new account (or `ownerId`); whoever is signed in stays signed in
async function aVendor(
  status: "PUBLISHED" | "VERIFIED" = "PUBLISHED",
  ownerId?: string,
): Promise<VendorProfile> {
  const cookie = browser.cookie;
  const owner = ownerId ?? (await signIn("Kay Vendor")).id;
  browser.cookie = cookie;
  const profile = await vendorRepo.create(owner, {
    slug: `dj-${accounts}`,
    businessName: "DJ Kaycee",
    businessKind: "SOLE_TRADER",
    category: "DJ_MUSIC",
    description: "Afrobeats, amapiano and old school.",
    country: "NG",
    region: "NG-LA",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, {
    status,
    verifiedAt: new Date(),
    publishedAt: status === "PUBLISHED" ? new Date() : null,
  }))!;
}

// One of `ownerId`'s events, `daysAgo` days ago, with the vendor attached in `status`
async function anEventWith(
  ownerId: string,
  vendor: VendorProfile,
  { daysAgo = 10, status = "ACCEPTED" as EventVendorStatus } = {},
) {
  const event = await eventRepo.create(ownerId, {
    slug: `party-${crypto.randomUUID().slice(0, 8)}`,
    type: "BIRTHDAY",
    title: "Tola's 30th",
    date: new Date(Date.now() - daysAgo * DAY),
    timezone: "Africa/Lagos",
  });
  return prisma.eventVendor.create({ data: { eventId: event.id, vendorId: vendor.id, status } });
}

const outside = {
  rating: 5,
  text: "Kept the dance floor full all night, and arrived early to set up.",
  eventDate: new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10),
  eventType: "WEDDING",
};

const post = (slug: string, body: unknown) =>
  reviews.POST(
    new NextRequest(`http://localhost/api/vendors/${slug}/reviews`, {
      method: "POST",
      headers: browser.cookie ? { cookie: browser.cookie } : {},
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  );

const render = async (slug: string, all = false) =>
  renderToStaticMarkup(
    createElement(
      ReduxProvider,
      null,
      await VendorPage({
        params: Promise.resolve({ slug }),
        searchParams: Promise.resolve(all ? { reviews: "all" } : {}),
      }),
    ),
  );

describe("POST /api/vendors/[slug]/reviews (T-817)", () => {
  it("saves an outside review with its event date and type", async () => {
    const vendor = await aVendor();
    const author = await signIn();

    const response = await post(vendor.slug, outside);

    expect(response.status).toBe(201);
    const saved = await prisma.vendorReview.findFirstOrThrow();
    expect(saved).toMatchObject({
      vendorId: vendor.id,
      authorUserId: author.id,
      eventVendorId: null,
      rating: 5,
      eventType: "WEDDING",
    });
    expect(saved.eventDate?.toISOString().slice(0, 10)).toBe(outside.eventDate);
  });

  it("allows one general review per person, plus one per Attendly event", async () => {
    const vendor = await aVendor();
    const author = await signIn();
    const link = await anEventWith(author.id, vendor);

    expect((await post(vendor.slug, outside)).status).toBe(201);
    expect((await post(vendor.slug, outside)).status).toBe(409);
    expect((await post(vendor.slug, { ...outside, eventVendorId: link.id })).status).toBe(201);
    expect((await post(vendor.slug, { ...outside, eventVendorId: link.id })).status).toBe(400);

    const fromEvent = await prisma.vendorReview.findFirstOrThrow({
      where: { eventVendorId: link.id },
    });
    // Copied from the event: Lagos date, its type
    expect(fromEvent.eventType).toBe("BIRTHDAY");
  });

  it("refuses an Attendly event that isn't the author's, wasn't accepted or hasn't happened", async () => {
    const vendor = await aVendor();
    const someoneElse = await signIn("Other Host");
    const theirs = await anEventWith(someoneElse.id, vendor);
    const author = await signIn();
    const invited = await anEventWith(author.id, vendor, { status: "INVITED" });
    const upcoming = await anEventWith(author.id, vendor, { daysAgo: -10 });

    for (const link of [theirs, invited, upcoming]) {
      const response = await post(vendor.slug, { ...outside, eventVendorId: link.id });
      expect(response.status).toBe(400);
    }
    expect(await prisma.vendorReview.count()).toBe(0);
  });

  it("asks an outside review for a past event date and its type", async () => {
    const vendor = await aVendor();
    await signIn();

    const missing = await post(vendor.slug, { rating: 4, text: outside.text });
    expect(missing.status).toBe(400);
    const { details } = (await missing.json()) as {
      details: { fieldErrors: Record<string, string[]> };
    };
    expect(Object.keys(details.fieldErrors).sort()).toEqual(["eventDate", "eventType"]);

    const future = new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10);
    expect((await post(vendor.slug, { ...outside, eventDate: future })).status).toBe(400);
    expect((await post(vendor.slug, { ...outside, rating: 6 })).status).toBe(400);
    expect((await post(vendor.slug, { ...outside, text: "Great!" })).status).toBe(400);
  });

  it("refuses signed-out, unverified, the vendor's own account and unlisted vendors", async () => {
    const vendor = await aVendor();
    expect((await post(vendor.slug, outside)).status).toBe(401);

    await signIn("Unverified Person", false);
    expect((await post(vendor.slug, outside)).status).toBe(403);

    const owner = await signIn();
    const own = await aVendor("PUBLISHED", owner.id);
    expect((await post(own.slug, outside)).status).toBe(403);

    const unlisted = await aVendor("VERIFIED");
    await signIn();
    expect((await post(unlisted.slug, outside)).status).toBe(404);
    expect(await prisma.vendorReview.count()).toBe(0);
  });

  it("limits how many reviews one person writes a day", async () => {
    const vendor = await aVendor();
    const author = await signIn();
    for (let i = 0; i < 5; i++) await perAuthorLimiter.consume(author.id);

    expect((await post(vendor.slug, outside)).status).toBe(429);
  });
});

describe("reviews on a vendor's page and cards (T-817)", () => {
  it("shows the summary with the verified count, verified bookings first, names shortened", async () => {
    const vendor = await aVendor();
    const host = await signIn("Ngozi Adeyemi");
    const link = await anEventWith(host.id, vendor);
    await post(vendor.slug, {
      ...outside,
      eventVendorId: link.id,
      rating: 4,
      text: "Booked through Attendly and they were superb.",
    });
    await signIn("Bola Ige");
    await post(vendor.slug, {
      ...outside,
      rating: 3,
      text: "Fine on the night, a little late to arrive.",
    });
    browser.cookie = "";

    const html = await render(vendor.slug);

    expect(html).toContain("3.5 · 2 reviews · 1 verified Attendly booking");
    expect(html.indexOf("Booked through Attendly")).toBeLessThan(html.indexOf("Fine on the night"));
    expect(html).toContain("Verified booking");
    expect(html).toContain("Ngozi A.");
    expect(html).not.toContain("Adeyemi");
    expect(html).toContain("Log in to write a review");

    const [summary] = (await vendorRepo.list({}, 1)).vendors.map(({ rating }) => rating);
    expect(summary).toEqual({ average: 3.5, count: 2, verified: 1 });
  });

  it("stops counting a booking as verified once the link is removed, keeping the review", async () => {
    const vendor = await aVendor();
    const host = await signIn();
    const link = await anEventWith(host.id, vendor);
    await post(vendor.slug, { ...outside, eventVendorId: link.id });

    await prisma.eventVendor.delete({ where: { id: link.id } });

    expect((await vendorReviewRepo.summaries([vendor.id])).get(vendor.id)).toEqual({
      average: 5,
      count: 1,
      verified: 0,
    });
  });

  it("leaves hidden reviews out of the page and the summary", async () => {
    const vendor = await aVendor();
    await signIn();
    await post(vendor.slug, outside);
    await prisma.vendorReview.updateMany({
      data: { hiddenAt: new Date(), hiddenReason: "Spam" },
    });

    expect(await vendorReviewRepo.summaries([vendor.id])).toEqual(new Map());
    expect(await render(vendor.slug)).toContain("No reviews yet.");
  });

  it("offers the author's past Attendly events, then thanks them once nothing is left", async () => {
    const vendor = await aVendor();
    const host = await signIn();
    const link = await anEventWith(host.id, vendor);

    const html = await render(vendor.slug);
    expect(html).toContain("Write a review");
    expect(html).toContain(`value="${link.id}"`);
    expect(html).toContain("Outside Attendly");

    await post(vendor.slug, outside);
    await post(vendor.slug, { ...outside, eventVendorId: link.id });

    expect(await render(vendor.slug)).toContain("Thanks for reviewing DJ Kaycee.");
  });

  it("shows the first 10 reviews with a link to all of them", async () => {
    const vendor = await aVendor();
    for (let i = 0; i < 12; i++) {
      const author = await signIn(`Person ${i}`);
      await prisma.vendorReview.create({
        data: {
          vendorId: vendor.id,
          authorUserId: author.id,
          rating: 4,
          text: `Review number ${i} for the page.`,
        },
      });
    }
    browser.cookie = "";

    const first = await render(vendor.slug);
    expect(first.match(/Review number/g)).toHaveLength(10);
    expect(first).toContain("Show all 12 reviews");
    expect((await render(vendor.slug, true)).match(/Review number/g)).toHaveLength(12);
  });
});
