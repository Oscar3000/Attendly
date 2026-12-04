import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { VendorStatus } from "@prisma/client";
import type { OperatorRole } from "@/lib/operator-roles";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { reinstateVendor, revokeVerification, suspendVendor } from "./actions";
import OperatorVendorsPage from "./page";
import OperatorVendorPage from "./[vendorId]/page";
import VendorDashboardPage from "../../vendor/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor",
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

async function signIn(email: string, role?: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  outbox.length = 0;
  return prisma.user.update({ where: { email }, data: role ? { role } : {} });
}

// A vendor in a status, created without changing who's signed in
async function vendor(
  slug: string,
  status: VendorStatus = "PUBLISHED",
  verified = true,
): Promise<VendorProfile> {
  const user = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Owner", email: `${slug}@example.com` },
  });
  const profile = await vendorRepo.create(user.id, {
    slug,
    businessName: `${slug} Ltd`,
    businessKind: "SOLE_TRADER",
    category: "CATERING",
    description: "Good food.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, {
    status,
    verifiedAt: verified ? new Date("2026-11-01") : null,
    publishedAt: status === "PUBLISHED" ? new Date() : null,
  }))!;
}

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const suspend = (id: string, reason: string) => suspendVendor(id, {}, form({ reason }));
const revoke = (id: string, reason: string) => revokeVerification(id, {}, form({ reason }));
const reload = (profile: VendorProfile) =>
  prisma.vendorProfile.findUniqueOrThrow({ where: { id: profile.id } });
const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("the vendors list", () => {
  it("shows support every profile, searchable by owner's email and status", async () => {
    await signIn("support@example.com", "support");
    await vendor("mama-t");
    await vendor("draft-co", "DRAFT", false);
    await prisma.vendorInquiry.create({
      data: {
        vendorId: (await vendorRepo.getBySlug("mama-t"))!.id,
        name: "A",
        email: "a@b.c",
        message: "Hello there!",
      },
    });

    const all = renderToStaticMarkup(
      await OperatorVendorsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(all).toContain("mama-t Ltd");
    expect(all).toContain("draft-co Ltd");
    expect(all).toContain("2 vendors");

    const byEmail = renderToStaticMarkup(
      await OperatorVendorsPage({ searchParams: Promise.resolve({ q: "draft-co@" }) }),
    );
    expect(byEmail).toContain("draft-co Ltd");
    expect(byEmail).not.toContain("mama-t Ltd");
    const drafts = renderToStaticMarkup(
      await OperatorVendorsPage({ searchParams: Promise.resolve({ status: "DRAFT" }) }),
    );
    expect(drafts).not.toContain("mama-t Ltd");
  });

  it("is a 404 for an ordinary account, and support sees no moderation controls", async () => {
    const profile = await vendor("mama-t");
    await signIn("host@example.com");
    expect(await digestOf(OperatorVendorsPage({ searchParams: Promise.resolve({}) }))).toContain(
      "404",
    );

    await signIn("support@example.com", "support");
    const html = renderToStaticMarkup(
      await OperatorVendorPage({ params: Promise.resolve({ vendorId: profile.id }) }),
    );
    expect(html).toContain("mama-t Ltd");
    expect(html).not.toContain("Suspend this listing");
    expect(await digestOf(suspend(profile.id, "Nope"))).toContain("404");
  });
});

describe("suspending", () => {
  it("takes a live listing off the directory with a reason, audited, and tells the vendor", async () => {
    const admin = await signIn("admin@example.com", "admin");
    const profile = await vendor("mama-t");

    expect(await suspend(profile.id, " Photos copied from another studio. ")).toEqual({
      done: "Suspended.",
    });

    expect(await reload(profile)).toMatchObject({
      status: "SUSPENDED",
      suspensionReason: "Photos copied from another studio.",
      publishedAt: null,
    });
    expect(await vendorRepo.getBySlug("mama-t")).toBeUndefined();
    expect((await vendorRepo.list({}, 1)).total).toBe(0);
    expect(await prisma.operatorAction.findFirst()).toMatchObject({
      operatorId: admin.id,
      targetType: "VENDOR",
      targetId: profile.id,
      action: "vendor.suspend",
      note: "Photos copied from another studio.",
      metadata: expect.objectContaining({ from: "PUBLISHED", to: "SUSPENDED" }),
    });
    expect(outbox.map(({ to, subject }) => [to, subject])).toEqual([
      ["mama-t@example.com", "mama-t Ltd is suspended on Attendly"],
    ]);
  });

  it("needs a reason, and leaves drafts alone", async () => {
    await signIn("admin@example.com", "admin");
    const live = await vendor("mama-t");
    const draft = await vendor("draft-co", "DRAFT", false);
    expect((await suspend(live.id, "  ")).error).toMatch(/Give a reason/);
    expect((await suspend(draft.id, "Spam")).error).toMatch(/status changed/);
    expect((await reload(live)).status).toBe("PUBLISHED");
    expect(await prisma.operatorAction.count()).toBe(0);
  });

  it("shows the vendor why on their dashboard", async () => {
    await signIn("admin@example.com", "admin");
    const profile = await vendor("mama-t");
    await suspend(profile.id, "Photos copied from another studio.");

    // The vendor signs in to their own account
    const owner = await signIn("mama-t-owner@example.com");
    await prisma.vendorProfile.update({ where: { id: profile.id }, data: { userId: owner.id } });

    const html = renderToStaticMarkup(await VendorDashboardPage());
    expect(html).toContain("Suspended");
    expect(html).toContain("Photos copied from another studio.");
  });

  it("won't let an operator moderate their own business", async () => {
    const admin = await signIn("admin@example.com", "admin");
    const profile = await vendor("mama-t");
    await prisma.vendorProfile.update({ where: { id: profile.id }, data: { userId: admin.id } });
    expect((await suspend(profile.id, "Mine")).error).toMatch(/your own business/);
    expect((await reload(profile)).status).toBe("PUBLISHED");
  });
});

describe("reinstating", () => {
  it("puts a verified business back to verified, and a never-verified one back to draft", async () => {
    await signIn("owner@example.com", "owner");
    const verified = await vendor("mama-t");
    const unverified = await vendor("new-co", "PENDING_REVIEW", false);
    await suspend(verified.id, "Checking a report");
    await suspend(unverified.id, "Checking a report");
    outbox.length = 0;

    expect(await reinstateVendor(verified.id)).toEqual({ done: "Reinstated." });
    await reinstateVendor(unverified.id);

    expect(await reload(verified)).toMatchObject({ status: "VERIFIED", suspensionReason: null });
    expect((await reload(unverified)).status).toBe("DRAFT");
    expect(outbox.map(({ subject }) => subject)).toEqual([
      "mama-t Ltd is no longer suspended",
      "new-co Ltd is no longer suspended",
    ]);
    expect(
      (await prisma.operatorAction.findMany({ where: { action: "vendor.reinstate" } })).length,
    ).toBe(2);
  });
});

describe("revoking verification", () => {
  it("sends a live listing back to the verification queue, audited, and tells the vendor", async () => {
    await signIn("admin@example.com", "admin");
    const profile = await vendor("mama-t");

    expect((await revoke(profile.id, "The CAC number belongs to another business.")).done).toMatch(
      /revoked/,
    );

    expect(await reload(profile)).toMatchObject({
      status: "PENDING_REVIEW",
      publishedAt: null,
      submittedAt: expect.any(Date),
    });
    expect((await vendorDocumentRepo.queue()).map(({ profile: queued }) => queued.id)).toEqual([
      profile.id,
    ]);
    expect(await prisma.operatorAction.findFirst()).toMatchObject({
      action: "vendor.revoke",
      note: "The CAC number belongs to another business.",
    });
    expect(outbox[0]).toMatchObject({
      to: "mama-t@example.com",
      subject: "We need to verify mama-t Ltd again",
    });
  });

  it("only applies to verified businesses", async () => {
    await signIn("admin@example.com", "admin");
    const pending = await vendor("new-co", "PENDING_REVIEW", false);
    expect((await revoke(pending.id, "Why")).error).toMatch(/status changed/);
  });
});
