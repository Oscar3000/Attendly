import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { OperatorRole } from "@/lib/operator-roles";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { reportLimiter } from "@/server/vendors/vendor-reports";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as reports from "../../../api/vendors/[slug]/reports/route";
import { decideReport } from "./actions";
import ReportsPage from "./page";
import OperatorVendorPage from "../vendors/[vendorId]/page";
import VendorPage from "../../../vendors/[slug]/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
const outbox = vi.hoisted(() => [] as Email[]);
vi.mock("@/server/email/send-email", () => ({
  canSendEmail: () => true,
  sendEmail: async (email: Email) => {
    outbox.push(email);
  },
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
  outbox.length = 0;
});

let ips = 0;

async function signIn(email: string, role?: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  outbox.length = 0;
  return prisma.user.update({ where: { email }, data: role ? { role } : {} });
}

async function aVendor(ownerId?: string): Promise<VendorProfile> {
  const owner =
    ownerId ??
    (
      await prisma.user.create({
        data: { id: crypto.randomUUID(), name: "Kay", email: `${crypto.randomUUID()}@x.ng` },
      })
    ).id;
  const profile = await vendorRepo.create(owner, {
    slug: `dj-${crypto.randomUUID().slice(0, 8)}`,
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
    status: "PUBLISHED",
    verifiedAt: new Date(),
    publishedAt: new Date(),
  }))!;
}

async function aReview(vendor: VendorProfile, hidden = false) {
  const author = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Bola Ige", email: `${crypto.randomUUID()}@x.ng` },
  });
  return prisma.vendorReview.create({
    data: {
      vendorId: vendor.id,
      authorUserId: author.id,
      rating: 1,
      text: "Terrible, the owner is a crook and lives at 4 Allen Avenue.",
      ...(hidden ? { hiddenAt: new Date(), hiddenReason: "Earlier report" } : {}),
    },
  });
}

// A report from a fresh IP, so the per-IP limit never gets in the way
const report = (slug: string, body: Record<string, unknown>) => {
  ips += 1;
  return reports.POST(
    new NextRequest(`http://localhost/api/vendors/${slug}/reports`, {
      method: "POST",
      headers: { "x-real-ip": `10.0.0.${ips}` },
      body: JSON.stringify({ details: "It shares someone's home address.", ...body }),
    }),
    { params: Promise.resolve({ slug }) },
  );
};

const decide = (id: string, decision: string, resolution: string) => {
  const data = new FormData();
  data.set("decision", decision);
  data.set("resolution", resolution);
  return decideReport(id, {}, data);
};

const queue = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await ReportsPage({ searchParams: Promise.resolve(params) }));

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("reporting a review (T-817d)", () => {
  it("stores a report about a visible review, with the review reasons, and tells staff", async () => {
    await signIn("support@attendly.ng", "support");
    browser.cookie = "";
    const vendor = await aVendor();
    const review = await aReview(vendor);

    const response = await report(vendor.slug, {
      reason: "PRIVATE_DETAILS",
      reviewId: review.id,
      email: "Watcher@Example.com",
    });

    expect(response.status).toBe(201);
    expect(await prisma.report.findFirstOrThrow()).toMatchObject({
      targetType: "REVIEW",
      targetId: review.id,
      reason: "PRIVATE_DETAILS",
      reporterEmail: "watcher@example.com",
    });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      to: "support@attendly.ng",
      subject: "Review reported: DJ Kaycee",
      replyTo: "watcher@example.com",
    });
    expect(outbox[0]!.text).toContain("Bola Ige's review of DJ Kaycee");
  });

  it("refuses a listing reason for a review, and a hidden or another vendor's review", async () => {
    const vendor = await aVendor();
    const other = await aVendor();
    const theirs = await aReview(other);
    const hidden = await aReview(vendor, true);

    expect(
      (await report(vendor.slug, { reason: "STOLEN_PHOTOS", reviewId: theirs.id })).status,
    ).toBe(400);
    expect((await report(vendor.slug, { reason: "ABUSIVE", reviewId: theirs.id })).status).toBe(
      404,
    );
    expect((await report(vendor.slug, { reason: "ABUSIVE", reviewId: hidden.id })).status).toBe(
      404,
    );
    // And a review reason isn't a listing reason
    expect((await report(vendor.slug, { reason: "FAKE_REVIEW" })).status).toBe(400);
    expect(await prisma.report.count()).toBe(0);
  });

  it("offers Report this review under each visible review", async () => {
    const vendor = await aVendor();
    await aReview(vendor);

    const html = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorPage({ params: Promise.resolve({ slug: vendor.slug }) }),
      ),
    );

    expect(html).toContain("Report this review");
    expect(html).toContain("Report this listing");
  });
});

describe("review reports in the queue (T-817d)", () => {
  it("shows the review, and an admin hides it: report resolved, review hidden, both audited", async () => {
    const vendor = await aVendor();
    const review = await aReview(vendor);
    await report(vendor.slug, {
      reason: "PRIVATE_DETAILS",
      reviewId: review.id,
      email: "watcher@example.com",
    });
    const reportId = (await prisma.report.findFirstOrThrow()).id;
    await signIn("admin@attendly.ng", "admin");

    const html = await queue();
    expect(html).toContain("Review of DJ Kaycee");
    expect(html).toContain("lives at 4 Allen Avenue");
    expect(html).toContain(`/dashboard/operator/vendors/${vendor.id}#review-${review.id}`);
    expect(html).toContain("Hide the review");

    const result = await decide(reportId, "HIDE_REVIEW", "Shares a home address");

    expect(result).toEqual({ done: "Review hidden, report resolved." });
    expect(await prisma.vendorReview.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject(
      { hiddenReason: "Shares a home address" },
    );
    expect(await prisma.report.findUniqueOrThrow({ where: { id: reportId } })).toMatchObject({
      status: "RESOLVED",
      resolution: "Shares a home address",
    });
    expect(
      (await prisma.operatorAction.findMany({ orderBy: { createdAt: "asc" } }))
        .map(({ action }) => action)
        .sort(),
    ).toEqual(["report.resolve", "review.hide"]);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.text).toContain("Thanks for reporting a review of DJ Kaycee");
    expect(outbox[0]!.text).toContain("taken action on the review");
  });

  it("doesn't let support hide, nor hide from a listing report", async () => {
    const vendor = await aVendor();
    const review = await aReview(vendor);
    await report(vendor.slug, { reason: "ABUSIVE", reviewId: review.id });
    await report(vendor.slug, { reason: "MISLEADING" });
    const [reviewReport, listingReport] = await prisma.report.findMany({
      orderBy: { createdAt: "asc" },
    });

    await signIn("support@attendly.ng", "support");
    expect(await queue()).not.toContain("Hide the review");
    expect(await digestOf(decide(reviewReport!.id, "HIDE_REVIEW", "No"))).toContain("404");

    await signIn("admin@attendly.ng", "admin");
    expect(await decide(listingReport!.id, "HIDE_REVIEW", "No")).toEqual({
      error: "Only a report about a review can hide one.",
    });
    expect(await prisma.vendorReview.count({ where: { hiddenAt: { not: null } } })).toBe(0);
    expect(await prisma.report.count({ where: { status: "NEW" } })).toBe(2);
  });

  it("counts review reports with the vendor's, and lists them under ?vendor=", async () => {
    const vendor = await aVendor();
    const review = await aReview(vendor);
    await report(vendor.slug, { reason: "ABUSIVE", reviewId: review.id });
    await report(vendor.slug, { reason: "MISLEADING" });
    await report((await aVendor()).slug, { reason: "MISLEADING" });
    await signIn("support@attendly.ng", "support");

    const page = renderToStaticMarkup(
      await OperatorVendorPage({ params: Promise.resolve({ vendorId: vendor.id }) }),
    );
    expect(page).toContain("2 new reports about this listing");
    const listed = await queue({ vendor: vendor.id });
    expect(listed.match(/<article/g)).toHaveLength(2);
  });

  it("is still limited per IP", async () => {
    const vendor = await aVendor();
    const review = await aReview(vendor);
    for (let i = 0; i < 5; i++) await reportLimiter.consume("10.9.9.9");

    const response = await reports.POST(
      new NextRequest(`http://localhost/api/vendors/${vendor.slug}/reports`, {
        method: "POST",
        headers: { "x-real-ip": "10.9.9.9" },
        body: JSON.stringify({
          reason: "ABUSIVE",
          details: "Rude and untrue.",
          reviewId: review.id,
        }),
      }),
      { params: Promise.resolve({ slug: vendor.slug }) },
    );
    expect(response.status).toBe(429);
  });
});
