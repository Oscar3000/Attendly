import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { PUT } from "./route";
import * as publish from "./publish/route";
import VendorProfilePage from "../../../dashboard/vendor/profile/page";
import VendorDashboardPage from "../../../dashboard/vendor/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor/profile",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

const DESCRIPTION =
  "Jollof, small chops and grills for weddings and birthdays across Lagos, from fifty guests to a thousand.";

// What the editor sends for the profile signIn() creates
const form = {
  businessName: "Mama T's Kitchen",
  businessKind: "REGISTERED",
  registrationNumber: "RC1234567",
  slug: "mama-t-s-kitchen",
  category: "CATERING",
  secondaryCategories: [],
  specialty: "",
  description: DESCRIPTION,
  country: "NG",
  region: "NG-LA",
  serviceArea: "",
  priceBand: null,
  eventTypes: ["WEDDING"],
  phone: "",
  whatsapp: "0801 234 5678",
  website: "",
  instagram: "",
  contactEmail: "",
  showPhonePublicly: false,
};

async function signIn({
  status = "DRAFT",
  email = "vendor@example.com",
  ...fields
}: Partial<VendorProfile> & {
  status?: VendorStatus;
  email?: string;
} = {}) {
  browser.cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug: form.slug,
    businessName: form.businessName,
    businessKind: "REGISTERED",
    registrationNumber: "RC1234567",
    category: "CATERING",
    country: "NG",
    region: "NG-LA",
    description: DESCRIPTION,
    eventTypes: ["WEDDING"],
    whatsapp: "+2348012345678",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
    ...fields,
  });
  return (await vendorRepo.update(profile.id, {
    status,
    ...(status === "PUBLISHED" ? { publishedAt: new Date("2026-11-01") } : {}),
  }))!;
}

const addImage = (vendorId: string) =>
  prisma.vendorImage.create({
    data: { vendorId, bytes: Buffer.from("webp"), contentType: "image/webp", position: 0 },
  });

const put = (body: unknown, cookie = browser.cookie) =>
  PUT(
    new NextRequest("http://localhost/api/vendor/profile", {
      method: "PUT",
      headers: cookie ? { cookie } : {},
      body: JSON.stringify(body),
    }),
    undefined,
  );

const setPublished = (published: boolean, cookie = browser.cookie) =>
  (published ? publish.POST : publish.DELETE)(
    new NextRequest("http://localhost/api/vendor/profile/publish", {
      method: published ? "POST" : "DELETE",
      headers: cookie ? { cookie } : {},
    }),
    undefined,
  );

const reload = (profile: VendorProfile) =>
  prisma.vendorProfile.findUniqueOrThrow({ where: { id: profile.id } });

const fieldErrors = async (response: Response) =>
  Object.keys(
    ((await response.json()) as { details: { fieldErrors: Record<string, string[]> } }).details
      .fieldErrors,
  );

describe("PUT /api/vendor/profile", () => {
  it("needs an account with a vendor profile", async () => {
    expect((await put(form, "")).status).toBe(401);
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await put(form)).status).toBe(404);
  });

  it("saves every field, normalised", async () => {
    const profile = await signIn();

    const response = await put({
      ...form,
      registrationNumber: " rc 765-4321 ",
      secondaryCategories: ["CAKE_DESSERTS", "RENTALS"],
      specialty: " Small chops ",
      serviceArea: "Lagos and Ogun",
      priceBand: 2,
      eventTypes: ["WEDDING", "BIRTHDAY", "WEDDING"],
      phone: "+234 1 234 5678",
      whatsapp: "0802 222 3333",
      website: "mamat.ng",
      instagram: "https://www.instagram.com/mama.t/",
      contactEmail: "Bookings@MamaT.ng",
      showPhonePublicly: true,
    });

    expect(response.status).toBe(200);
    const saved = await reload(profile);
    expect(saved).toMatchObject({
      registrationNumber: "RC7654321",
      secondaryCategories: ["CAKE_DESSERTS", "RENTALS"],
      specialty: "Small chops",
      serviceArea: "Lagos and Ogun",
      priceBand: 2,
      eventTypes: ["WEDDING", "BIRTHDAY"],
      phone: "+23412345678",
      whatsapp: "+2348022223333",
      website: "https://mamat.ng/",
      instagram: "mama.t",
      contactEmail: "bookings@mamat.ng",
      showPhonePublicly: true,
      status: "DRAFT",
    });
    // The owner's view, without the account or the verifying operator
    const { vendor } = (await response.json()) as { vendor: Record<string, unknown> };
    expect(vendor).toMatchObject({ registrationNumber: "RC7654321", status: "DRAFT" });
    expect(vendor).not.toHaveProperty("userId");
    expect(vendor).not.toHaveProperty("verifiedByUserId");
  });

  it("clears optional fields left blank, and drops a sole trader's registration number", async () => {
    const profile = await signIn({ specialty: "Grills", website: "https://mamat.ng/" });

    await put({ ...form, businessKind: "SOLE_TRADER" });

    expect(await reload(profile)).toMatchObject({
      specialty: null,
      website: null,
      businessKind: "SOLE_TRADER",
      registrationNumber: null,
    });
  });

  it.each([
    [
      "a secondary category that's the main one",
      { secondaryCategories: ["CATERING"] },
      "secondaryCategories",
    ],
    [
      "three secondary categories",
      { secondaryCategories: ["VENUE", "DJ_MUSIC", "RENTALS"] },
      "secondaryCategories",
    ],
    ["a plain http website", { website: "http://mamat.ng" }, "website"],
    ["a website that isn't one", { website: "javascript:alert(1)" }, "website"],
    ["an Instagram handle with spaces", { instagram: "mama t" }, "instagram"],
    ["a phone number that isn't one", { whatsapp: "12345" }, "whatsapp"],
    ["a malformed registration number", { registrationNumber: "1234567" }, "registrationNumber"],
    ["a price band of 5", { priceBand: 5 }, "priceBand"],
    ["a long specialty", { specialty: "x".repeat(61) }, "specialty"],
    ["a description over the limit", { description: "x".repeat(2001) }, "description"],
    ["a contact email that isn't one", { contactEmail: "mama" }, "contactEmail"],
  ])("refuses %s", async (_case, change, field) => {
    const profile = await signIn();
    const before = await reload(profile);

    const response = await put({ ...form, ...change });

    expect(response.status).toBe(400);
    expect(await fieldErrors(response)).toContain(field);
    expect(await reload(profile)).toEqual(before);
  });

  describe("the page address", () => {
    it("changes once", async () => {
      const profile = await signIn();

      expect((await put({ ...form, slug: "Mama-T" })).status).toBe(200);
      expect(await reload(profile)).toMatchObject({
        slug: "mama-t",
        slugChangedAt: expect.any(Date),
      });

      const again = await put({ ...form, slug: "mama-t-lagos" });
      expect(again.status).toBe(400);
      expect(await fieldErrors(again)).toEqual(["slug"]);
      // Saving the rest with the same address still works
      expect((await put({ ...form, slug: "mama-t", specialty: "Grills" })).status).toBe(200);
    });

    it("refuses a reserved word, a malformed one and another vendor's", async () => {
      await signIn({ email: "other@example.com", slug: "taken" });
      const profile = await signIn();

      for (const slug of ["new", "vendors", "api", "mama_t", "ab", "taken"]) {
        const response = await put({ ...form, slug });
        expect(response.status, slug).toBe(400);
        expect(await fieldErrors(response)).toEqual(["slug"]);
      }
      expect(await reload(profile)).toMatchObject({ slug: form.slug, slugChangedAt: null });
    });
  });

  describe("after verification", () => {
    it.each(["VERIFIED", "PUBLISHED"] as const)(
      "asks before a new business name sends a %s profile back for review",
      async (status) => {
        const profile = await signIn({ status });
        const renamed = { ...form, businessName: "Mama T Catering" };

        const unconfirmed = await put(renamed);
        expect(unconfirmed.status).toBe(409);
        expect(await unconfirmed.json()).toMatchObject({
          details: { requiresReview: true, fields: ["businessName"] },
        });
        expect(await reload(profile)).toMatchObject({ businessName: form.businessName, status });

        expect((await put({ ...renamed, acknowledgeReview: true })).status).toBe(200);
        expect(await reload(profile)).toMatchObject({
          businessName: "Mama T Catering",
          status: "PENDING_REVIEW",
          publishedAt: null,
        });
      },
    );

    it("sends a new registration number back for review too", async () => {
      const profile = await signIn({ status: "VERIFIED" });

      await put({ ...form, registrationNumber: "RC7654321", acknowledgeReview: true });

      expect((await reload(profile)).status).toBe("PENDING_REVIEW");
    });

    it("keeps the status when other fields change, or the number is only reformatted", async () => {
      const profile = await signIn({ status: "PUBLISHED" });

      const response = await put({
        ...form,
        registrationNumber: "rc 1234567",
        description: `${DESCRIPTION} Now with desserts.`,
        secondaryCategories: ["CAKE_DESSERTS"],
        slug: "mama-t",
      });

      expect(response.status).toBe(200);
      expect(await reload(profile)).toMatchObject({ status: "PUBLISHED", slug: "mama-t" });
    });

    it("keeps a live page's description and a way to reach the vendor", async () => {
      const profile = await signIn({ status: "PUBLISHED" });

      const short = await put({ ...form, description: "Jollof." });
      expect(short.status).toBe(400);
      expect(await fieldErrors(short)).toEqual(["description"]);
      const unreachable = await put({ ...form, whatsapp: "" });
      expect(unreachable.status).toBe(400);
      expect(await fieldErrors(unreachable)).toEqual(["phone"]);
      expect((await reload(profile)).whatsapp).toBe("+2348012345678");

      // A draft can be short and contactless
      await signIn({ email: "draft@example.com", slug: "draft" });
      expect(
        (await put({ ...form, slug: "draft", description: "Jollof.", whatsapp: "" })).status,
      ).toBe(200);
    });

    it("won't change a suspended listing's business details", async () => {
      const profile = await signIn({ status: "SUSPENDED" });

      const response = await put({ ...form, businessName: "New name", acknowledgeReview: true });

      expect(response.status).toBe(409);
      expect(await reload(profile)).toMatchObject({
        businessName: form.businessName,
        status: "SUSPENDED",
      });
      // Other fields still save
      expect((await put({ ...form, specialty: "Grills" })).status).toBe(200);
    });
  });
});

describe("/api/vendor/profile/publish", () => {
  it("needs an account with a vendor profile", async () => {
    expect((await setPublished(true, "")).status).toBe(401);
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await setPublished(true)).status).toBe(404);
    expect((await setPublished(false)).status).toBe(404);
  });

  it("publishes a verified profile with everything it needs", async () => {
    const profile = await signIn({ status: "VERIFIED" });
    await addImage(profile.id);

    const response = await setPublished(true);

    expect(response.status).toBe(200);
    expect(await reload(profile)).toMatchObject({
      status: "PUBLISHED",
      publishedAt: expect.any(Date),
    });
    expect(await vendorRepo.getBySlug(profile.slug)).toBeDefined();
  });

  it.each(["DRAFT", "PENDING_REVIEW", "REJECTED", "SUSPENDED"] as const)(
    "won't publish a %s profile",
    async (status) => {
      const profile = await signIn({ status });
      await addImage(profile.id);

      expect((await setPublished(true)).status).toBe(409);
      expect((await reload(profile)).status).toBe(status);
    },
  );

  it("says what a verified profile still lacks", async () => {
    const profile = await signIn({ status: "VERIFIED", description: "Jollof.", whatsapp: null });

    const response = await setPublished(true);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      details: { gaps: ["description", "image", "contact"] },
    });
    expect((await reload(profile)).status).toBe("VERIFIED");
  });

  it("unpublishes back to verified, and publishes again without a review", async () => {
    const profile = await signIn({ status: "PUBLISHED" });
    await addImage(profile.id);

    expect((await setPublished(false)).status).toBe(200);
    expect(await reload(profile)).toMatchObject({ status: "VERIFIED", publishedAt: null });
    expect(await vendorRepo.getBySlug(profile.slug)).toBeUndefined();

    expect((await setPublished(true)).status).toBe(200);
    expect((await reload(profile)).status).toBe("PUBLISHED");
  });

  it("treats publishing a live page and unpublishing a hidden one as done", async () => {
    await signIn({ status: "PUBLISHED" });
    expect((await setPublished(true)).status).toBe(200);
    await signIn({ email: "verified@example.com", slug: "verified", status: "VERIFIED" });
    expect((await setPublished(false)).status).toBe(200);
  });

  it("won't unpublish a profile that isn't live or verified", async () => {
    const profile = await signIn({ status: "SUSPENDED" });
    expect((await setPublished(false)).status).toBe(409);
    expect((await reload(profile)).status).toBe("SUSPENDED");
  });
});

describe("the profile editor page", () => {
  const render = async () =>
    renderToStaticMarkup(createElement(ReduxProvider, null, await VendorProfilePage()));

  it("shows the saved profile, with Publish only once verified", async () => {
    await signIn();
    const draft = await render();
    expect(draft).toContain('value="Mama T&#x27;s Kitchen"');
    expect(draft).toContain("Before you can publish");
    expect(draft).not.toContain("Publish my page");

    await signIn({ email: "verified@example.com", slug: "verified", status: "VERIFIED" });
    expect(await render()).toContain("Publish my page");
    await signIn({ email: "live@example.com", slug: "live", status: "PUBLISHED" });
    const live = await render();
    expect(live).toContain("Unpublish");
    expect(live).toContain('href="/vendors/live"');
  });

  it("stops offering the page address once it has changed", async () => {
    await signIn({ slugChangedAt: new Date() } as Partial<VendorProfile>);
    const html = await render();
    expect(html).not.toContain('id="slug"');
    expect(html).toContain("/vendors/mama-t-s-kitchen");
  });

  it("moves a complete draft on to verification on the dashboard", async () => {
    const profile = await signIn();
    expect(renderToStaticMarkup(await VendorDashboardPage())).toMatch(
      /aria-current="step"[^>]*>.*Complete your profile/,
    );

    await addImage(profile.id);

    expect(renderToStaticMarkup(await VendorDashboardPage())).toMatch(
      /aria-current="step"[^>]*>.*Submit for verification/,
    );
  });
});
