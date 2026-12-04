import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/server/db/client";
import { LEGAL } from "@/lib/legal";
import { vendorStatsRepo } from "@/server/repositories/vendor-stats.repo";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { AppHeader } from "@/components/admin/app-header";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../tests/helpers/auth";
import { POST } from "../../api/vendor/route";
import AccountPage from "../../account/page";
import NewVendorPage from "./new/page";
import VendorDashboardPage from "./page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
// The vendor nav and form use Next's router, which only runs inside Next
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor",
  useRouter: () => ({ push: () => {} }),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

const valid = {
  businessName: "Mama T's Kitchen",
  businessKind: "REGISTERED",
  category: "CATERING",
  country: "NG",
  region: "NG-LA",
  description: "Jollof for five hundred.",
  eventTypes: ["WEDDING", "WEDDING", "BIRTHDAY"],
  acceptTerms: true,
};

const register = (body: unknown, cookie = browser.cookie) =>
  POST(
    new NextRequest("http://localhost/api/vendor", {
      method: "POST",
      headers: cookie ? { cookie } : {},
      body: JSON.stringify(body),
    }),
    undefined,
  );

async function signIn(email = "vendor@example.com") {
  browser.cookie = await sessionCookieFor(email);
  return prisma.user.findUniqueOrThrow({ where: { email } });
}

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

// Every string in a rendered element tree (text, hrefs, props passed to client components)
function stringsIn(node: unknown, seen = new WeakSet<object>()): string {
  if (typeof node === "string" || typeof node === "number") return `${node}\n`;
  if (!node || typeof node !== "object" || seen.has(node)) return "";
  seen.add(node);
  if (Array.isArray(node)) return node.map((child) => stringsIn(child, seen)).join("");
  const { props } = node as { props?: object };
  return Object.values(props ?? node)
    .map((value) => stringsIn(value, seen))
    .join("");
}

describe("POST /api/vendor", () => {
  it("needs an account", async () => {
    expect((await register(valid, "")).status).toBe(401);
  });

  it("creates a draft profile with a slug, the country's currency and the accepted terms", async () => {
    const user = await signIn();

    const response = await register(valid);

    expect(response.status).toBe(201);
    const { vendor } = (await response.json()) as { vendor: { id: string; slug: string } };
    expect(vendor.slug).toBe("mama-t-s-kitchen");
    expect(await vendorRepo.getByUserId(user.id)).toMatchObject({
      id: vendor.id,
      businessName: "Mama T's Kitchen",
      status: "DRAFT",
      currency: "NGN",
      eventTypes: ["WEDDING", "BIRTHDAY"],
      termsVersion: LEGAL.termsVersion,
    });
  });

  it("numbers a slug that's taken", async () => {
    await signIn("first@example.com");
    await register(valid);
    await signIn("second@example.com");

    const { vendor } = (await (await register(valid)).json()) as { vendor: { slug: string } };

    expect(vendor.slug).toBe("mama-t-s-kitchen-2");
  });

  it("never takes a reserved word as the slug", async () => {
    await signIn();
    const { vendor } = (await (await register({ ...valid, businessName: "Vendors" })).json()) as {
      vendor: { slug: string };
    };
    expect(vendor.slug).toBe("vendors-2");
  });

  it("refuses a second profile for the same account", async () => {
    const user = await signIn();
    await register(valid);

    const response = await register({ ...valid, businessName: "Another business" });

    expect(response.status).toBe(409);
    expect(await prisma.vendorProfile.count({ where: { userId: user.id } })).toBe(1);
  });

  it.each([
    ["without accepting the terms", { acceptTerms: false }, "acceptTerms"],
    ["from a country that isn't open yet", { country: "GH", region: "GH-AA" }, "country"],
    ["with a region from another list", { region: "Lagos" }, "region"],
    ["with an unknown category", { category: "WEDDINGS" }, "category"],
    ["without an event type", { eventTypes: [] }, "eventTypes"],
    ["without a description", { description: "   " }, "description"],
    ["with a one-letter name", { businessName: " M " }, "businessName"],
  ])("refuses a registration %s", async (_case, change, field) => {
    await signIn();

    const response = await register({ ...valid, ...change });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { details: { fieldErrors: Record<string, string[]> } };
    expect(Object.keys(body.details.fieldErrors)).toContain(field);
    expect(await prisma.vendorProfile.count()).toBe(0);
  });

  it("gives a name with nothing URL-safe a vendor slug", async () => {
    await signIn();
    const { vendor } = (await (await register({ ...valid, businessName: "🎂🎂" })).json()) as {
      vendor: { slug: string };
    };
    expect(vendor.slug).toBe("vendor");
  });
});

describe("the vendor pages", () => {
  it("sends an account without a profile from the dashboard to Become a vendor", async () => {
    await signIn();

    expect(await digestOf(VendorDashboardPage())).toContain("/dashboard/vendor/new");
    // The form posts through RTK Query, so it needs the store
    const form = createElement(ReduxProvider, null, await NewVendorPage());
    expect(renderToStaticMarkup(form)).toContain("Become a vendor");
  });

  it("sends a vendor from Become a vendor to their dashboard, which shows where they are", async () => {
    await signIn();
    await register(valid);

    expect(await digestOf(NewVendorPage())).toContain("/dashboard/vendor;");
    const html = renderToStaticMarkup(await VendorDashboardPage());
    expect(html).toContain("Mama T&#x27;s Kitchen");
    expect(html).toContain("CATERING · LAGOS");
    expect(html).toMatch(/aria-current="step"[^>]*>.*Complete your profile/);
    // No public page to link to until it's published
    expect(html).not.toContain("View public page");
  });

  it("links a published profile to its public page", async () => {
    const user = await signIn();
    await register(valid);
    const profile = (await vendorRepo.getByUserId(user.id))!;
    await vendorRepo.update(profile.id, { status: "PUBLISHED", publishedAt: new Date() });

    const html = renderToStaticMarkup(await VendorDashboardPage());

    expect(html).toContain('href="/vendors/mama-t-s-kitchen"');
    expect(html).not.toContain('aria-current="step"');
  });

  it("shows this month's numbers once the page has been published, not before (T-815)", async () => {
    const user = await signIn();
    await register(valid);
    const profile = (await vendorRepo.getByUserId(user.id))!;
    expect(renderToStaticMarkup(await VendorDashboardPage())).not.toContain("This month");

    await vendorRepo.update(profile.id, { status: "PUBLISHED", publishedAt: new Date() });
    await vendorStatsRepo.record("profileViews", [profile.id]);
    await vendorStatsRepo.record("profileViews", [profile.id]);
    await vendorStatsRepo.record("homepageImpressions", [profile.id]);

    const html = renderToStaticMarkup(await VendorDashboardPage());
    expect(html).toContain("This month");
    expect(html).toMatch(/Profile views<\/dt><dd[^>]*>2</);
    expect(html).toMatch(/Homepage impressions<\/dt><dd[^>]*>1</);
    expect(html).toContain("Profile views, last 90 days");
    expect(html).toContain("2 in all");
  });

  it("sends signed-out visitors to log in", async () => {
    expect(await digestOf(VendorDashboardPage())).toContain("/login");
    expect(await digestOf(NewVendorPage())).toContain("/signup?next=/dashboard/vendor/new");
  });

  it("shows a Vendor link in the header and a Vendor section on the account page", async () => {
    await signIn();
    expect(stringsIn(await AppHeader())).not.toContain("/dashboard/vendor");
    expect(stringsIn(await AccountPage())).not.toContain("Mama T's Kitchen");

    await register(valid);

    expect(stringsIn(await AppHeader())).toContain("/dashboard/vendor");
    expect(stringsIn(await AccountPage())).toContain("Mama T's Kitchen");
  });
});
