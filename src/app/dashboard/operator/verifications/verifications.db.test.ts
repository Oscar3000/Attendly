import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorDocumentKind, VendorStatus } from "@prisma/client";
import type { OperatorRole } from "@/lib/operator-roles";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as operatorDocument from "../../../api/operator/vendors/[id]/documents/[docId]/route";
import { approveVendor, rejectVendor } from "./actions";
import VerificationsPage from "./page";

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

const PDF = Buffer.from("%PDF-1.4\n%%EOF\n");
const DAY = 24 * 60 * 60 * 1000;

// Signs in as a new account, with a staff role if given
async function signIn(email: string, role?: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  outbox.length = 0;
  return prisma.user.update({ where: { email }, data: role ? { role } : {} });
}

// A vendor waiting for review (or in another status), with a CAC certificate, created without
// changing who's signed in
async function vendor(
  email: string,
  {
    status = "PENDING_REVIEW",
    submittedAt = new Date(),
  }: { status?: VendorStatus; submittedAt?: Date } = {},
) {
  const cookie = browser.cookie;
  await sessionCookieFor(email);
  browser.cookie = cookie;
  outbox.length = 0;
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug: email.split("@")[0]!,
    businessName: `${email.split("@")[0]} Ltd`,
    businessKind: "REGISTERED",
    registrationNumber: "RC1234567",
    category: "CATERING",
    country: "NG",
    region: "NG-LA",
    description: "Jollof for five hundred.",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  await prisma.vendorProfile.update({ where: { id: profile.id }, data: { status, submittedAt } });
  const document = await addDocument(profile.id);
  return { profile: (await vendorRepo.findById(profile.id))!, document, user };
}

const addDocument = (
  vendorId: string,
  kind: VendorDocumentKind = "CAC_CERTIFICATE",
  reviewedAt: Date | null = null,
) =>
  prisma.vendorDocument.create({
    data: { vendorId, kind, bytes: PDF, contentType: "application/pdf", reviewedAt },
  });

const reload = (profile: VendorProfile) =>
  prisma.vendorProfile.findUniqueOrThrow({ where: { id: profile.id } });

const reject = (vendorId: string, reason: string) => {
  const form = new FormData();
  form.set("reason", reason);
  return rejectVendor(vendorId, {}, form);
};

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

const readDocument = (vendorId: string, docId: string, cookie = browser.cookie) =>
  operatorDocument.GET(
    new NextRequest(`http://localhost/api/operator/vendors/${vendorId}/documents/${docId}`, {
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ id: vendorId, docId }) },
  );

describe("the verification queue", () => {
  it("lists profiles under review oldest first, with their documents", async () => {
    await signIn("admin@example.com", "admin");
    const newer = await vendor("newer@example.com", { submittedAt: new Date(Date.now() - DAY) });
    const older = await vendor("older@example.com", {
      submittedAt: new Date(Date.now() - 3 * DAY),
    });
    await vendor("draft@example.com", { status: "DRAFT" });

    const html = renderToStaticMarkup(await VerificationsPage());

    expect(html.indexOf("older Ltd")).toBeLessThan(html.indexOf("newer Ltd"));
    expect(html).not.toContain("draft Ltd");
    expect(html).toContain("RC1234567");
    expect(html).toContain(
      `/api/operator/vendors/${older.profile.id}/documents/${older.document.id}`,
    );
    expect(html).toContain(
      `/api/operator/vendors/${newer.profile.id}/documents/${newer.document.id}`,
    );
  });

  it("is closed to support and a 404 for an ordinary account", async () => {
    await signIn("support@example.com", "support");
    expect(await digestOf(VerificationsPage())).toContain("404");
    await signIn("host@example.com");
    expect(await digestOf(VerificationsPage())).toContain("404");
  });

  it("won't let an operator review their own business", async () => {
    const admin = await signIn("admin@example.com", "admin");
    const { profile } = await vendor("other@example.com");
    await prisma.vendorProfile.update({ where: { id: profile.id }, data: { userId: admin.id } });

    expect(renderToStaticMarkup(await VerificationsPage())).toContain("This is your own business");
    expect(await approveVendor(profile.id)).toEqual({
      error: "This is your own business. Another operator must review it.",
    });
    expect((await reload(profile)).status).toBe("PENDING_REVIEW");
  });

  it("shows how many reviewed documents are past their 30 days", async () => {
    await signIn("admin@example.com", "admin");
    const { profile } = await vendor("old@example.com", { status: "VERIFIED" });
    await addDocument(profile.id, "OTHER", new Date(Date.now() - 31 * DAY));

    expect(renderToStaticMarkup(await VerificationsPage())).toMatch(
      /1 reviewed document is past the 30 days/,
    );
  });
});

describe("approving", () => {
  it("verifies the profile, marks its documents reviewed, audits it and emails the vendor", async () => {
    const admin = await signIn("admin@example.com", "admin");
    const { profile, document } = await vendor("mama@example.com");

    expect(await approveVendor(profile.id)).toEqual({ done: "approved" });

    expect(await reload(profile)).toMatchObject({
      status: "VERIFIED",
      verifiedAt: expect.any(Date),
      verifiedByUserId: admin.id,
    });
    expect(
      (await prisma.vendorDocument.findUniqueOrThrow({ where: { id: document.id } })).reviewedAt,
    ).toBeInstanceOf(Date);
    expect(await prisma.operatorAction.findMany()).toEqual([
      expect.objectContaining({
        operatorId: admin.id,
        role: "admin",
        targetType: "VENDOR",
        targetId: profile.id,
        action: "vendor.verify",
        metadata: {
          businessName: "mama Ltd",
          businessKind: "REGISTERED",
          registrationNumber: "RC1234567",
          documentKinds: ["CAC_CERTIFICATE"],
        },
      }),
    ]);
    expect(outbox.map(({ to, subject }) => [to, subject])).toEqual([
      ["mama@example.com", "mama Ltd is verified on Attendly"],
    ]);
  });

  it("decides once: a second decision changes nothing", async () => {
    await signIn("owner@example.com", "owner");
    const { profile } = await vendor("mama@example.com");
    await approveVendor(profile.id);

    expect((await reject(profile.id, "Too late")).error).toMatch(/already decided/);
    expect((await reload(profile)).status).toBe("VERIFIED");
    expect(await prisma.operatorAction.count()).toBe(1);
  });

  it("is refused to support", async () => {
    await signIn("support@example.com", "support");
    const { profile } = await vendor("mama@example.com");

    expect(await digestOf(approveVendor(profile.id))).toContain("404");
    expect((await reload(profile)).status).toBe("PENDING_REVIEW");
  });
});

describe("rejecting", () => {
  it("needs a reason, which the vendor sees and is emailed", async () => {
    await signIn("admin@example.com", "admin");
    const { profile } = await vendor("mama@example.com");

    expect((await reject(profile.id, "   ")).error).toMatch(/Say what's wrong/);
    expect((await reload(profile)).status).toBe("PENDING_REVIEW");

    expect(await reject(profile.id, " The scan is cut off. ")).toEqual({ done: "rejected" });
    expect(await reload(profile)).toMatchObject({
      status: "REJECTED",
      rejectionReason: "The scan is cut off.",
      verifiedAt: null,
    });
    expect(await prisma.operatorAction.findFirst()).toMatchObject({
      action: "vendor.reject",
      note: "The scan is cut off.",
    });
    expect(outbox[0]).toMatchObject({ to: "mama@example.com" });
    expect(outbox[0]!.text).toContain("The scan is cut off.");
  });
});

describe("GET /api/operator/vendors/[id]/documents/[docId]", () => {
  it("sends a verifier the document, private and sandboxed", async () => {
    await signIn("admin@example.com", "admin");
    const { profile, document } = await vendor("mama@example.com");

    const response = await readDocument(profile.id, document.id);

    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PDF);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-security-policy")).toBe("sandbox");
  });

  it("refuses support (403) and ordinary accounts (404)", async () => {
    const { profile, document } = await vendor("mama@example.com");
    await signIn("support@example.com", "support");
    expect((await readDocument(profile.id, document.id)).status).toBe(403);
    await signIn("host@example.com");
    expect((await readDocument(profile.id, document.id)).status).toBe(404);
  });

  it("finds a document only through the profile it belongs to", async () => {
    await signIn("admin@example.com", "admin");
    const a = await vendor("a@example.com");
    const b = await vendor("b@example.com");

    expect((await readDocument(a.profile.id, b.document.id)).status).toBe(404);
  });
});

describe("document retention", () => {
  it("deletes documents reviewed more than 30 days ago, and nothing else", async () => {
    const { profile } = await vendor("mama@example.com");
    const old = await addDocument(profile.id, "OTHER", new Date(Date.now() - 31 * DAY));
    const recent = await addDocument(profile.id, "OTHER", new Date(Date.now() - 29 * DAY));

    expect(await vendorDocumentRepo.deleteExpired(new Date(), 30)).toBe(1);

    const left = (await prisma.vendorDocument.findMany({ select: { id: true } })).map(
      ({ id }) => id,
    );
    expect(left).not.toContain(old.id);
    expect(left).toContain(recent.id);
    // The unreviewed one stays too
    expect(left).toHaveLength(2);
  });
});
