import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../../tests/helpers/auth";
import * as reports from "./route";
import VendorPage from "../../../../vendors/[slug]/page";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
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

// The limiter lives as long as the module: each test reports from its own address
let ip = "";
beforeEach(async () => {
  outbox.length = 0;
  ip = `10.1.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
  for (const [email, role] of [
    ["owner@example.com", "owner"],
    ["admin@example.com", "admin"],
    ["support@example.com", "support"],
    ["host@example.com", null],
  ] as const) {
    await prisma.user.create({ data: { id: crypto.randomUUID(), name: email, email, role } });
  }
});

async function vendor(status: VendorStatus = "PUBLISHED") {
  const user = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Owner", email: "mama@example.com" },
  });
  const profile = await vendorRepo.create(user.id, {
    slug: "mama-t",
    businessName: "Mama T's Kitchen",
    businessKind: "SOLE_TRADER",
    category: "CATERING",
    description: "Good food.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, { status, publishedAt: new Date() }))!;
}

const valid = {
  reason: "STOLEN_PHOTOS",
  details: "These are photos from Lumen Studios' gallery.",
  email: "Watcher@Example.com",
  website: "",
};

const report = (body: unknown, slug = "mama-t", cookie = "") =>
  reports.POST(
    new NextRequest(`http://localhost/api/vendors/${slug}/reports`, {
      method: "POST",
      headers: { "x-real-ip": ip, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  );

describe("POST /api/vendors/[slug]/reports", () => {
  it("stores the report for the queue and emails every staff member who resolves reports, with Reply-To the reporter", async () => {
    const profile = await vendor();

    expect((await report(valid)).status).toBe(201);

    const stored = await prisma.report.findFirstOrThrow();
    expect(stored).toMatchObject({
      targetType: "VENDOR",
      targetId: profile.id,
      reason: "STOLEN_PHOTOS",
      details: valid.details,
      reporterEmail: "watcher@example.com",
      reporterUserId: null,
      status: "NEW",
    });

    expect(outbox.map(({ to }) => to).sort()).toEqual([
      "admin@example.com",
      "owner@example.com",
      "support@example.com",
    ]);
    expect(outbox[0]).toMatchObject({
      subject: "Listing reported: Mama T's Kitchen",
      replyTo: "watcher@example.com",
    });
    expect(outbox[0]!.text).toContain("The photos are someone else's");
    expect(outbox[0]!.text).toContain("Lumen Studios' gallery");
    expect(outbox[0]!.text).toContain(`/dashboard/operator/reports?id=${stored.id}`);
  });

  it("records a signed-in reporter's account", async () => {
    await vendor();
    const cookie = await sessionCookieFor("signed-in@example.com");
    expect((await report(valid, "mama-t", cookie)).status).toBe(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "signed-in@example.com" } });
    expect((await prisma.report.findFirstOrThrow()).reporterUserId).toBe(user.id);
  });

  it("takes an anonymous report", async () => {
    await vendor();
    expect((await report({ ...valid, email: "" })).status).toBe(201);
    expect((await prisma.report.findFirstOrThrow()).reporterEmail).toBeNull();
    expect(outbox[0]).not.toHaveProperty("replyTo");
    expect(outbox[0]!.text).toContain("without an email address");
  });

  it("pretends to a bot that filled the honeypot, and sends nothing", async () => {
    await vendor();
    expect((await report({ ...valid, website: "spam" })).status).toBe(201);
    expect(outbox).toEqual([]);
    expect(await prisma.report.count()).toBe(0);
  });

  it("is a 404 for a listing that isn't public", async () => {
    await vendor("SUSPENDED");
    expect((await report(valid)).status).toBe(404);
    expect(outbox).toEqual([]);
    expect(await prisma.report.count()).toBe(0);
  });

  it.each([
    ["no reason", { reason: "" }, "reason"],
    ["too few details", { details: "Bad" }, "details"],
    ["an email that isn't one", { email: "watcher" }, "email"],
  ])("refuses %s", async (_case, change, field) => {
    await vendor();
    const response = await report({ ...valid, ...change });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { details: { fieldErrors: Record<string, string[]> } };
    expect(Object.keys(body.details.fieldErrors)).toContain(field);
  });

  it("stops one address after 5 reports an hour", async () => {
    await vendor();
    for (let n = 0; n < 5; n++) expect((await report(valid)).status).toBe(201);
    expect((await report(valid)).status).toBe(429);
  });

  it("is offered at the foot of a listed vendor's page", async () => {
    await vendor();
    const html = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorPage({ params: Promise.resolve({ slug: "mama-t" }) }),
      ),
    );
    expect(html).toContain("Report this listing");
  });
});
