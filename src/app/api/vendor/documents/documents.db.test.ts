import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import type { VendorBusinessKind, VendorDocumentKind, VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { MAX_DOCUMENTS } from "@/lib/vendor-documents";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as documents from "./route";
import * as document from "./[id]/route";
import * as verification from "../verification/route";
import * as profileRoute from "../profile/route";
import VendorVerificationPage from "../../../dashboard/vendor/verification/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor/verification",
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

const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");

async function signIn({
  email = "vendor@example.com",
  status = "DRAFT",
  businessKind = "REGISTERED",
  registrationNumber = "RC1234567",
}: {
  email?: string;
  status?: VendorStatus;
  businessKind?: VendorBusinessKind;
  registrationNumber?: string | null;
} = {}) {
  browser.cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug: email.split("@")[0]!,
    businessName: "Lumen Studios",
    businessKind,
    registrationNumber,
    category: "PHOTOGRAPHY",
    country: "NG",
    region: "NG-LA",
    description: "Documentary wedding photography.",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, { status }))!;
}

async function staff(email: string, role: string | null) {
  await sessionCookieFor(email);
  await prisma.user.update({ where: { email }, data: { role } });
}

const photo = () =>
  sharp({ create: { width: 1200, height: 800, channels: 3, background: "#C07A54" } })
    .withExif({ IFD0: { ImageDescription: "GPS 6.45N 3.39E" } })
    .jpeg()
    .toBuffer();

function upload(kind: string, bytes: Buffer | string, cookie = browser.cookie) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new Blob([new Uint8Array(Buffer.from(bytes))]), "doc");
  return documents.POST(
    new NextRequest("http://localhost/api/vendor/documents", {
      method: "POST",
      headers: cookie ? { cookie } : {},
      body: form,
    }),
    undefined,
  );
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const read = (id: string, cookie = browser.cookie) =>
  document.GET(
    new NextRequest(`http://localhost/api/vendor/documents/${id}`, {
      headers: cookie ? { cookie } : {},
    }),
    ctx(id),
  );
const remove = (id: string, cookie = browser.cookie) =>
  document.DELETE(
    new NextRequest(`http://localhost/api/vendor/documents/${id}`, {
      method: "DELETE",
      headers: cookie ? { cookie } : {},
    }),
    ctx(id),
  );
const submit = (cookie = browser.cookie) =>
  verification.POST(
    new NextRequest("http://localhost/api/vendor/verification", {
      method: "POST",
      headers: cookie ? { cookie } : {},
    }),
    undefined,
  );

const seedDocument = (
  vendorId: string,
  kind: VendorDocumentKind = "CAC_CERTIFICATE",
  reviewedAt: Date | null = null,
) =>
  prisma.vendorDocument.create({
    data: { vendorId, kind, bytes: PDF, contentType: "application/pdf", reviewedAt },
  });

const reload = (profile: VendorProfile) =>
  prisma.vendorProfile.findUniqueOrThrow({ where: { id: profile.id } });

const fieldError = async (response: Response) =>
  ((await response.json()) as { details: { fieldErrors: Record<string, string[]> } }).details
    .fieldErrors;

describe("POST /api/vendor/documents", () => {
  it("needs an account with a vendor profile", async () => {
    expect((await upload("CAC_CERTIFICATE", PDF, "")).status).toBe(401);
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await upload("CAC_CERTIFICATE", PDF)).status).toBe(404);
  });

  it("keeps a PDF as uploaded and re-encodes a photo without its metadata", async () => {
    await signIn();

    expect((await upload("CAC_CERTIFICATE", PDF)).status).toBe(201);
    const response = await upload("OTHER", await photo());

    expect(response.status).toBe(201);
    const { documents: list } = (await response.json()) as {
      documents: { id: string; kind: string; contentType: string }[];
    };
    expect(list.map(({ kind, contentType }) => [kind, contentType])).toEqual([
      ["CAC_CERTIFICATE", "application/pdf"],
      ["OTHER", "image/webp"],
    ]);
    const pdf = await read(list[0]!.id);
    expect(Buffer.from(await pdf.arrayBuffer())).toEqual(PDF);
    const image = await sharp(
      Buffer.from(await (await read(list[1]!.id)).arrayBuffer()),
    ).metadata();
    expect(image).toMatchObject({ format: "webp", width: 1200 });
    expect(image.exif).toBeUndefined();
  });

  it.each([
    ["a kind this business doesn't need", "GOVERNMENT_ID", PDF, "kind"],
    ["an unknown kind", "PASSPORT", PDF, "kind"],
    ["a file that's neither a PDF nor a photo", "CAC_CERTIFICATE", "<html>hi</html>", "file"],
    ["an empty file", "CAC_CERTIFICATE", "", "file"],
  ])("refuses %s", async (_case, kind, bytes, field) => {
    const profile = await signIn();
    const response = await upload(kind, bytes);
    expect(response.status).toBe(400);
    expect(Object.keys(await fieldError(response))).toEqual([field]);
    expect(await prisma.vendorDocument.count({ where: { vendorId: profile.id } })).toBe(0);
  });

  it(`stops at ${MAX_DOCUMENTS} documents`, async () => {
    const profile = await signIn();
    for (let n = 0; n < MAX_DOCUMENTS; n++) await seedDocument(profile.id);

    const response = await upload("OTHER", PDF);

    expect(response.status).toBe(400);
    expect((await fieldError(response)).file![0]).toMatch(/Delete one/);
  });

  it("takes uploads under review, but not once verified", async () => {
    await signIn({ status: "PENDING_REVIEW" });
    expect((await upload("OTHER", PDF)).status).toBe(201);
    await signIn({ email: "verified@example.com", status: "VERIFIED" });
    expect((await upload("OTHER", PDF)).status).toBe(409);
  });
});

describe("/api/vendor/documents/[id]", () => {
  it("sends the file privately, sandboxed, and a PDF as a download", async () => {
    const profile = await signIn();
    const { id } = await seedDocument(profile.id);

    const response = await read(id);

    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "application/pdf",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "content-disposition": expect.stringMatching(/^attachment;/),
    });
  });

  it("gives another vendor's document a 404, to read and to delete", async () => {
    const victim = await signIn({ email: "victim@example.com" });
    const { id } = await seedDocument(victim.id);
    await signIn();

    expect((await read(id)).status).toBe(404);
    expect((await remove(id)).status).toBe(404);
    expect(await prisma.vendorDocument.count({ where: { id } })).toBe(1);
  });

  it("isn't served by /uploads", async () => {
    const profile = await signIn();
    const { id } = await seedDocument(profile.id);
    const uploads = await import("../../../uploads/[file]/route");

    const response = await uploads.GET(new Request("http://localhost"), {
      params: Promise.resolve({ file: `${id}.webp` }),
    });

    expect(response.status).toBe(404);
  });

  it("deletes a document before review, never during or after it", async () => {
    const profile = await signIn();
    const { id } = await seedDocument(profile.id);
    expect((await remove(id)).status).toBe(200);
    expect(await prisma.vendorDocument.count({ where: { vendorId: profile.id } })).toBe(0);

    for (const status of ["PENDING_REVIEW", "VERIFIED"] as const) {
      const other = await signIn({ email: `${status.toLowerCase()}@example.com`, status });
      const kept = await seedDocument(other.id);
      expect((await remove(kept.id)).status, status).toBe(409);
      expect(await prisma.vendorDocument.count({ where: { id: kept.id } })).toBe(1);
    }
  });
});

describe("POST /api/vendor/verification", () => {
  it("submits a profile with every required document and emails the verifiers", async () => {
    await staff("owner@example.com", "owner");
    await staff("admin@example.com", "admin");
    await staff("support@example.com", "support");
    const profile = await signIn();
    await seedDocument(profile.id);
    // Not the sign-ups' verification emails
    outbox.length = 0;

    const response = await submit();

    expect(response.status).toBe(200);
    expect(await reload(profile)).toMatchObject({
      status: "PENDING_REVIEW",
      submittedAt: expect.any(Date),
      rejectionReason: null,
    });
    // Support can't verify, so isn't asked to
    expect(outbox.map(({ to }) => to).sort()).toEqual(["admin@example.com", "owner@example.com"]);
    expect(outbox[0]!.subject).toBe("Vendor to verify: Lumen Studios");
  });

  it("says what's missing: documents and a registered business's number", async () => {
    const profile = await signIn({ registrationNumber: null });

    const response = await submit();

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      details: { missing: ["Your registration number, on your profile", "CAC certificate"] },
    });
    expect((await reload(profile)).status).toBe("DRAFT");
  });

  it("asks a sole trader for an ID and a selfie, and no number", async () => {
    const profile = await signIn({ businessKind: "SOLE_TRADER", registrationNumber: null });
    await seedDocument(profile.id, "GOVERNMENT_ID");
    expect(await (await submit()).json()).toMatchObject({
      details: { missing: ["Selfie with your ID"] },
    });

    await seedDocument(profile.id, "SELFIE");
    expect((await submit()).status).toBe(200);
  });

  it("doesn't count documents from a rejected submission", async () => {
    const profile = await signIn({ status: "REJECTED" });
    await seedDocument(profile.id, "CAC_CERTIFICATE", new Date());

    expect((await submit()).status).toBe(400);

    await seedDocument(profile.id);
    expect((await submit()).status).toBe(200);
  });

  it.each(["PENDING_REVIEW", "VERIFIED", "PUBLISHED", "SUSPENDED"] as const)(
    "won't resubmit a %s profile",
    async (status) => {
      const profile = await signIn({ status });
      await seedDocument(profile.id);
      expect((await submit()).status).toBe(409);
      expect((await reload(profile)).status).toBe(status);
    },
  );
});

describe("a reviewed change on a verified profile (T-804)", () => {
  it("puts it back in the queue as of now and emails the verifiers", async () => {
    await staff("admin@example.com", "admin");
    const profile = await signIn({ status: "VERIFIED" });
    outbox.length = 0;

    const response = await profileRoute.PUT(
      new NextRequest("http://localhost/api/vendor/profile", {
        method: "PUT",
        headers: { cookie: browser.cookie },
        body: JSON.stringify({
          businessName: "Lumen Photo",
          businessKind: "REGISTERED",
          registrationNumber: "RC1234567",
          slug: profile.slug,
          category: "PHOTOGRAPHY",
          description: "Documentary wedding photography.",
          country: "NG",
          region: "NG-LA",
          eventTypes: ["WEDDING"],
          acknowledgeReview: true,
        }),
      }),
      undefined,
    );

    expect(response.status).toBe(200);
    expect(await reload(profile)).toMatchObject({
      status: "PENDING_REVIEW",
      submittedAt: expect.any(Date),
    });
    expect(outbox.map(({ to, subject }) => [to, subject])).toEqual([
      ["admin@example.com", "Vendor to verify: Lumen Photo"],
    ]);
  });
});

describe("the verification page", () => {
  const render = async () =>
    renderToStaticMarkup(createElement(ReduxProvider, null, await VendorVerificationPage()));

  it("lists what the business must provide, with Submit for review", async () => {
    await signIn();
    const html = await render();
    expect(html).toContain("Documents for a registered business");
    expect(html).toContain("CAC certificate");
    expect(html).toContain("RC1234567");
    expect(html).toContain("Submit for review");
  });

  it("shows a rejection's reason", async () => {
    const profile = await signIn({ status: "REJECTED" });
    await prisma.vendorProfile.update({
      where: { id: profile.id },
      data: { rejectionReason: "The scan is cut off at the RC number." },
    });
    const html = await render();
    expect(html).toContain("The scan is cut off at the RC number.");
    expect(html).toContain("Submit for review");
  });

  it("offers no upload or submit once verified", async () => {
    await signIn({ status: "VERIFIED" });
    const html = await render();
    expect(html).toContain("Verified");
    expect(html).not.toContain("Submit for review");
    expect(html).not.toContain('type="file"');
  });
});
