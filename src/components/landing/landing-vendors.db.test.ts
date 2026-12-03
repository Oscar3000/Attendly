import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma, VendorCategory } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { vendorRepo, type VendorProfileInput } from "@/server/repositories/vendor.repo";
import HomePage from "@/app/page";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

let users = 0;
async function createUser(fields: Partial<Prisma.UserCreateInput> = {}) {
  users += 1;
  const user = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Vendor", email: `v${users}@example.com`, ...fields },
  });
  return user.id;
}

beforeEach(() => {
  users = 0;
});

const base: Omit<VendorProfileInput, "slug" | "businessName"> = {
  businessKind: "SOLE_TRADER",
  category: "CATERING",
  description: "Good food.",
  country: "NG",
  region: "NG-LA",
  eventTypes: ["WEDDING"],
  termsVersion: "test",
  termsAcceptedAt: new Date(),
};

async function vendor(
  name: string,
  fields: Partial<VendorProfileInput> = {},
  publishedAt = new Date(),
) {
  const profile = await vendorRepo.create(await createUser(), {
    ...base,
    slug: name.toLowerCase().replace(/\W+/g, "-"),
    businessName: name,
    ...fields,
  });
  return (await vendorRepo.update(profile.id, { status: "PUBLISHED", publishedAt }))!;
}

const DAY = 86_400_000;
const place = (vendorId: string, category: VendorCategory, startsIn = -DAY, endsIn = DAY) =>
  prisma.vendorPlacement.create({
    data: {
      vendorId,
      category,
      source: "MANUAL",
      startsAt: new Date(Date.now() + startsIn),
      endsAt: new Date(Date.now() + endsIn),
    },
  });

const render = async () => renderToStaticMarkup(await HomePage());
// The landing page's vendor section only
const section = (html: string) =>
  html.slice(
    html.indexOf('id="vendors"'),
    html.indexOf("</section>", html.indexOf('id="vendors"')),
  );

describe("the landing page's vendor section", () => {
  it("shows just the list-your-business card when there are no vendors", async () => {
    const html = section(await render());
    expect(html).toContain("Vendors for your day.");
    expect(html).toContain("List your business and get found here.");
    expect(html).toContain('href="/vendors"');
    expect(html).not.toContain("<article");
  });

  it("shows the newest vendors, not sponsored, while nobody has a placement", async () => {
    await vendor("Older Kitchen", {}, new Date(Date.now() - 10 * DAY));
    await vendor("Newer Kitchen");

    const html = section(await render());

    expect(html.indexOf("Newer Kitchen")).toBeLessThan(html.indexOf("Older Kitchen"));
    expect(html).not.toContain("Sponsored");
    expect(html).not.toContain("aria-pressed");
    expect(html).toContain("List your business and get found here.");
  });

  it("shows every placed vendor, sponsored, with a tab per placed category, and nobody else", async () => {
    const caterer = await vendor("Placed Caterer");
    const dj = await vendor("Placed DJ", {
      category: "DJ_MUSIC",
      secondaryCategories: ["MC_HOST"],
    });
    await vendor("Unplaced Kitchen");
    const ended = await vendor("Ended Kitchen");
    const hidden = await vendor("Hidden Kitchen");
    await place(caterer.id, "CATERING");
    await place(dj.id, "DJ_MUSIC");
    await place(dj.id, "MC_HOST");
    await place(ended.id, "CATERING", -3 * DAY, -DAY);
    await place(hidden.id, "CATERING");
    await prisma.user.update({ where: { id: hidden.userId }, data: { banned: true } });

    const html = section(await render());

    expect(html).toContain("Placed Caterer");
    // Placed in two categories, shown once under All
    expect(html.split("Placed DJ</a>").length - 1).toBe(1);
    for (const absent of ["Unplaced Kitchen", "Ended Kitchen", "Hidden Kitchen"]) {
      expect(html).not.toContain(absent);
    }
    expect(html).toContain("Sponsored");
    const tabs = [...html.matchAll(/aria-pressed="(?:true|false)"[^>]*>([^<]+)</g)].map(
      (m) => m[1],
    );
    expect(tabs).toEqual(["All", "Catering", "DJs &amp; music", "MCs &amp; hosts"]);
    expect(html).not.toContain("List your business and get found here.");
  });
});
