import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { vendorRepo, type VendorProfileInput } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../tests/helpers/auth";
import VendorPage, { generateMetadata } from "./page";
import OpengraphImage from "./opengraph-image";

const browser = vi.hoisted(() => ({ cookie: "", userAgent: "" }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      ...(browser.cookie ? { cookie: browser.cookie } : {}),
      ...(browser.userAgent ? { "user-agent": browser.userAgent } : {}),
    }),
}));
// Counting views (T-815) runs after the response; here it runs at once, awaited by the test
const afterResponse = vi.hoisted(() => ({ tasks: [] as Promise<unknown>[] }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => afterResponse.tasks.push(task()),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
  browser.userAgent = "";
  afterResponse.tasks = [];
});

const fields: Omit<VendorProfileInput, "slug"> = {
  businessName: "Lumen Studios",
  businessKind: "REGISTERED",
  registrationNumber: "RC1234567",
  category: "PHOTOGRAPHY",
  secondaryCategories: ["VIDEOGRAPHY"],
  specialty: "Documentary",
  description: "We shoot weddings the way they happen.\nTwo photographers on the day.",
  country: "NG",
  region: "NG-LA",
  serviceArea: "Lagos, Ogun and destination weddings",
  priceBand: 3,
  eventTypes: ["WEDDING", "CORPORATE"],
  whatsapp: "+2348012345678",
  phone: "+2348099999999",
  website: "https://www.lumen.ng/",
  instagram: "lumen.studios",
  contactEmail: "private@lumen.ng",
  termsVersion: "test",
  termsAcceptedAt: new Date(),
};

// The vendor's account (signed in when `signIn`), and their profile in a status
async function vendor({
  status = "PUBLISHED",
  signIn = false,
  ...overrides
}: Partial<VendorProfileInput> & {
  status?: VendorStatus;
  signIn?: boolean;
} = {}) {
  const cookie = await sessionCookieFor("lumen@example.com");
  if (signIn) browser.cookie = cookie;
  const user = await prisma.user.findUniqueOrThrow({ where: { email: "lumen@example.com" } });
  const profile = await vendorRepo.create(user.id, {
    slug: "lumen-studios",
    ...fields,
    ...overrides,
  });
  const images = await Promise.all(
    [0, 1].map((position) =>
      prisma.vendorImage.create({
        data: {
          vendorId: profile.id,
          bytes: Buffer.from("x"),
          contentType: "image/webp",
          position,
        },
      }),
    ),
  );
  await vendorRepo.update(profile.id, {
    status,
    verifiedAt: status === "DRAFT" ? null : new Date("2026-10-14T10:00:00Z"),
    publishedAt: status === "PUBLISHED" ? new Date() : null,
  });
  return { profile, user, images };
}

const params = (slug = "lumen-studios") => ({ params: Promise.resolve({ slug }) });
// The root layout provides the store the inquiry form (T-811) uses
const render = async (slug?: string) =>
  renderToStaticMarkup(createElement(ReduxProvider, null, await VendorPage(params(slug))));
const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("/vendors/[slug] for the public", () => {
  it("shows the listed vendor: photos, categories, the verified date, where and the price band", async () => {
    const { images } = await vendor();

    const html = await render();

    expect(html).toContain("Lumen Studios</h1>");
    expect(html).toContain(`src="/uploads/${images[0]!.id}.webp"`);
    expect(html).toContain("Photo 1 of 2 from Lumen Studios");
    expect(html).toContain("Photography");
    expect(html).toContain("Videography");
    expect(html).toContain("Verified Oct 2026");
    expect(html).toContain("Lagos · Documentary · serves Lagos, Ogun and destination weddings");
    expect(html).toContain("₦₦₦");
    expect(html).toContain("Corporate events");
    expect(html).not.toContain("Birthdays");
    expect(html).not.toContain("Preview, not published");
  });

  it("links out to the website and Instagram, and hides numbers unless the vendor shows them", async () => {
    await vendor();

    const html = await render();

    expect(html).toContain('href="https://www.lumen.ng/"');
    expect(html).toContain('href="https://www.instagram.com/lumen.studios/"');
    expect(html).toContain('rel="noopener nofollow ugc"');
    expect(html).not.toContain("wa.me");
    for (const secret of ["+2348012345678", "+2348099999999", "private@lumen.ng", "RC1234567"]) {
      expect(html).not.toContain(secret);
    }
  });

  it("shows WhatsApp and phone when the vendor chose to", async () => {
    await vendor({ showPhonePublicly: true });

    const html = await render();

    expect(html).toContain('href="https://wa.me/2348012345678"');
    expect(html).toContain('href="tel:+2348099999999"');
  });

  it.each(["DRAFT", "PENDING_REVIEW", "VERIFIED", "REJECTED", "SUSPENDED"] as const)(
    "is a 404 while %s",
    async (status) => {
      await vendor({ status });
      browser.cookie = await sessionCookieFor("someone@example.com");
      expect(await digestOf(VendorPage(params()))).toContain("404");
    },
  );

  it("is a 404 while the owner is banned, and for a slug nobody has", async () => {
    const { user } = await vendor();
    await prisma.user.update({ where: { id: user.id }, data: { banned: true } });
    expect(await digestOf(VendorPage(params()))).toContain("404");
    expect(await digestOf(VendorPage(params("nobody")))).toContain("404");
  });

  it("is indexable, with its own title", async () => {
    await vendor();
    expect(await generateMetadata(params())).toMatchObject({
      title: "Lumen Studios · Photography in Lagos · Attendly",
      robots: { index: true, follow: true },
      alternates: { canonical: "/vendors/lumen-studios" },
    });
  });
});

describe("/vendors/[slug] as a preview", () => {
  it("shows its owner an unpublished profile with a banner, kept out of search", async () => {
    await vendor({ status: "VERIFIED", signIn: true });

    const html = await render();

    expect(html).toContain("Preview, not published. Verified, not published yet.");
    expect(html).toContain("Only you and Attendly staff");
    expect(html).toContain('href="/dashboard/vendor/profile"');
    expect((await generateMetadata(params())).robots).toEqual({ index: false, follow: false });
  });

  it("shows an operator any profile, as a preview", async () => {
    await vendor({ status: "SUSPENDED" });
    browser.cookie = await sessionCookieFor("support@example.com");
    await prisma.user.update({
      where: { email: "support@example.com" },
      data: { role: "support" },
    });

    const html = await render();

    expect(html).toContain("Suspended by Attendly.");
    expect(html).toContain("Only its owner and Attendly staff");
  });

  it("tells the owner when a ban hides their live page", async () => {
    const { user } = await vendor({ signIn: true });
    await prisma.user.update({ where: { id: user.id }, data: { banned: true } });

    expect(await render()).toContain(
      "Hidden from hosts while the owner&#x27;s account is suspended.",
    );
  });
});

describe("the link preview image", () => {
  it("is drawn for a listed vendor only, even for its signed-in owner", async () => {
    const { profile } = await vendor();
    const image = await OpengraphImage(params());
    expect(image.headers.get("content-type")).toBe("image/png");

    await vendorRepo.update(profile.id, { status: "VERIFIED" });
    browser.cookie = await sessionCookieFor("lumen-owner-session@example.com");
    await expect(OpengraphImage(params())).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });
});

describe("/vendors/[slug] profile views (T-815)", () => {
  const CHROME =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
  const views = async () => {
    await Promise.all(afterResponse.tasks);
    const rows = await prisma.vendorStatsDaily.findMany();
    return rows.reduce((sum, row) => sum + row.profileViews, 0);
  };

  it("counts a visit from a browser", async () => {
    await vendor();
    browser.userAgent = CHROME;

    await render();
    await render();

    expect(await views()).toBe(2);
  });

  it("doesn't count bots, link previews or visits without a user agent", async () => {
    await vendor();
    for (const userAgent of ["", "Googlebot/2.1", "WhatsApp/2.23.20.0"]) {
      browser.userAgent = userAgent;
      await render();
    }

    expect(await views()).toBe(0);
  });

  it("doesn't count the owner, or an owner's preview of an unlisted page", async () => {
    await vendor({ signIn: true });
    browser.userAgent = CHROME;
    await render();
    await prisma.vendorProfile.updateMany({ data: { status: "VERIFIED" } });
    await render();

    expect(await views()).toBe(0);
  });
});
