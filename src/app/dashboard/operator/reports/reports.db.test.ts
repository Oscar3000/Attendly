import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OperatorRole } from "@/lib/operator-roles";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { reportRepo } from "@/server/repositories/report.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { decideReport } from "./actions";
import ReportsPage from "./page";
import OperatorVendorPage from "../vendors/[vendorId]/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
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

async function vendor(slug: string, userId?: string): Promise<VendorProfile> {
  const owner =
    userId ??
    (
      await prisma.user.create({
        data: { id: crypto.randomUUID(), name: "Owner", email: `${slug}@example.com` },
      })
    ).id;
  const profile = await vendorRepo.create(owner, {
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
  return (await vendorRepo.update(profile.id, { status: "PUBLISHED", publishedAt: new Date() }))!;
}

const report = (vendorId: string, reporterEmail: string | null = "Watcher@Example.com") =>
  reportRepo.create({
    target: { type: "VENDOR", id: vendorId },
    reason: "STOLEN_PHOTOS",
    details: "These are photos from Lumen Studios' gallery.",
    reporterEmail,
    reporterUserId: null,
  });

const decide = (id: string, decision: string, resolution = "Photos match. Suspended.") => {
  const data = new FormData();
  data.set("decision", decision);
  data.set("resolution", resolution);
  return decideReport(id, {}, data);
};

const render = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await ReportsPage({ searchParams: Promise.resolve(params) }));

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("the reports queue", () => {
  it("lists new reports for every role, oldest first, with the vendor to act on", async () => {
    const mama = await vendor("mama-t");
    const other = await vendor("other-co");
    const first = await report(mama.id);
    await prisma.report.update({ where: { id: first.id }, data: { createdAt: new Date(0) } });
    await report(other.id, null);
    await report(mama.id);

    for (const role of ["owner", "admin", "support"] as const) {
      await signIn(`${role}@example.com`, role);
      const page = await render();
      expect(page).toContain("mama-t Ltd");
      expect(page).toContain("The photos are someone else&#x27;s");
      expect(page).toContain("watcher@example.com");
      expect(page).toContain("Reported without an email address");
      expect(page).toContain(`href="/dashboard/operator/vendors/${mama.id}"`);
      expect(page).toContain("1 other new report about them");
      expect(page).toContain("New (3)");
      // Every role resolves reports
      expect(page).toContain(">Resolve<");
      expect(page.indexOf("mama-t Ltd")).toBeLessThan(page.indexOf("other-co Ltd"));
    }
  });

  it("is a 404 for an ordinary account, page and action", async () => {
    const mama = await vendor("mama-t");
    const { id } = await report(mama.id);
    await signIn("host@example.com");
    expect(await digestOf(render())).toContain("404");
    expect(await digestOf(decide(id, "RESOLVED"))).toContain("404");
    expect((await prisma.report.findUniqueOrThrow({ where: { id } })).status).toBe("NEW");
  });

  it("shows one report by id, and every report about one listing", async () => {
    const mama = await vendor("mama-t");
    const other = await vendor("other-co");
    const { id } = await report(mama.id);
    await report(other.id);
    await signIn("support@example.com", "support");

    const one = await render({ id });
    expect(one).toContain("mama-t Ltd");
    expect(one).not.toContain("other-co Ltd");
    const about = await render({ vendor: other.id });
    expect(about).toContain("other-co Ltd");
    expect(about).not.toContain("mama-t Ltd");
    expect(await render({ id: "nope" })).toContain("There&#x27;s no such report.");
  });

  it("links a listing's new reports from its console page", async () => {
    const mama = await vendor("mama-t");
    await report(mama.id);
    await report(mama.id);
    await signIn("admin@example.com", "admin");
    const page = renderToStaticMarkup(
      await OperatorVendorPage({ params: Promise.resolve({ vendorId: mama.id }) }),
    );
    expect(page).toContain(`href="/dashboard/operator/reports?vendor=${mama.id}"`);
    expect(page).toContain("2 new reports about this listing");
  });

  it("keeps a report about a deleted listing", async () => {
    const mama = await vendor("mama-t");
    await report(mama.id);
    await prisma.vendorProfile.delete({ where: { id: mama.id } });
    await signIn("support@example.com", "support");
    expect(await render()).toContain("A deleted listing");
  });
});

describe("deciding a report", () => {
  it("resolves it with a staff note, audits it and tells the reporter, without the note", async () => {
    const mama = await vendor("mama-t");
    const { id } = await report(mama.id);
    const support = await signIn("support@example.com", "support");

    expect(await decide(id, "RESOLVED")).toEqual({ done: "Resolved." });

    expect(await prisma.report.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "RESOLVED",
      resolution: "Photos match. Suspended.",
      decidedByUserId: support.id,
    });
    expect(await prisma.operatorAction.findFirst()).toMatchObject({
      operatorId: support.id,
      role: "support",
      targetType: "REPORT",
      targetId: id,
      action: "report.resolve",
      note: "Photos match. Suspended.",
      metadata: { about: { type: "VENDOR", id: mama.id }, reason: "STOLEN_PHOTOS" },
    });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: "watcher@example.com" });
    expect(outbox[0]!.text).toContain("mama-t Ltd");
    expect(outbox[0]!.text).toContain("taken action");
    expect(outbox[0]!.text).not.toContain("Photos match");

    const resolved = await render({ status: "RESOLVED" });
    expect(resolved).toContain("Photos match. Suspended.");
    expect(resolved).toContain("support@example.com");
    expect(await render()).toContain("No new reports.");
  });

  it("dismisses one, emailing nobody when the reporter left no address", async () => {
    const mama = await vendor("mama-t");
    const { id } = await report(mama.id, null);
    await signIn("admin@example.com", "admin");

    expect(await decide(id, "DISMISSED", "Their own photos; checked the originals.")).toEqual({
      done: "Dismissed.",
    });
    expect((await prisma.report.findUniqueOrThrow({ where: { id } })).status).toBe("DISMISSED");
    expect((await prisma.operatorAction.findFirstOrThrow()).action).toBe("report.dismiss");
    expect(outbox).toEqual([]);
  });

  it("decides a report once", async () => {
    const mama = await vendor("mama-t");
    const { id } = await report(mama.id);
    await signIn("admin@example.com", "admin");

    await decide(id, "RESOLVED");
    expect(await decide(id, "DISMISSED")).toEqual({
      error: "Someone already decided this report. Reload the queue.",
    });
    expect(await prisma.operatorAction.count()).toBe(1);
    expect((await prisma.report.findUniqueOrThrow({ where: { id } })).status).toBe("RESOLVED");
  });

  it("refuses a report about the operator's own business", async () => {
    const admin = await signIn("admin@example.com", "admin");
    const own = await vendor("my-biz", admin.id);
    const { id } = await report(own.id);

    expect(await decide(id, "DISMISSED")).toEqual({
      error: "This report is about your own business. Another operator must decide it.",
    });
    expect(await render()).toContain("Another operator must decide it.");
    expect(await prisma.operatorAction.count()).toBe(0);
  });

  it.each([
    ["no note", { decision: "RESOLVED", resolution: "  " }, "Say what you did"],
    ["no decision", { decision: "MAYBE", resolution: "Looked." }, "Choose Resolve or Dismiss."],
  ])("refuses %s", async (_case, fields, message) => {
    const mama = await vendor("mama-t");
    const { id } = await report(mama.id);
    await signIn("admin@example.com", "admin");
    expect((await decide(id, fields.decision, fields.resolution)).error).toContain(message);
    expect((await prisma.report.findUniqueOrThrow({ where: { id } })).status).toBe("NEW");
  });
});
