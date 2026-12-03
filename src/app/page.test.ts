import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import HomePage from "./page";

const cookie = vi.hoisted(() => ({ value: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(cookie.value ? { cookie: cookie.value } : {}),
}));
// The account behind the cookie, and whether it has a vendor profile (T-803)
const account = vi.hoisted(() => ({ vendor: false }));
vi.mock("@/server/auth/current-user", () => ({
  getCurrentUser: async () => ({ id: "user-1" }),
}));
vi.mock("@/server/repositories/vendor.repo", () => ({
  vendorRepo: {
    getByUserId: async () => (account.vendor ? { id: "vendor-1" } : undefined),
    // The vendor section (T-809, landing-vendors.db.test.ts): no vendors yet
    listPlacedNow: async () => [],
    list: async () => ({ vendors: [], total: 0, page: 1, pageCount: 1 }),
  },
}));

async function render(sessionCookie: string, vendor = false) {
  cookie.value = sessionCookie;
  account.vendor = vendor;
  return renderToStaticMarkup(await HomePage());
}

const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

describe("landing page", () => {
  it("offers sign-up and log-in to visitors", async () => {
    const html = await render("");

    expect(html).toContain("Create your event");
    expect(links(html)).toEqual(expect.arrayContaining(["/signup", "/login", "#how-it-works"]));
    expect(links(html)).not.toContain("/dashboard");
  });

  it("offers signed-in hosts their events instead", async () => {
    const html = await render("better-auth.session_token=any-value");

    expect(html).toContain("Go to your events");
    expect(links(html)).toContain("/dashboard");
    expect(links(html)).not.toContain("/signup");
    expect(links(html)).not.toContain("/login");
    expect(links(html)).not.toContain("/dashboard/vendor");
  });

  it("offers vendors their vendor dashboard too", async () => {
    const html = await render("better-auth.session_token=any-value", true);

    expect(links(html)).toEqual(expect.arrayContaining(["/dashboard", "/dashboard/vendor"]));
  });

  it("doesn't mention the original wedding", async () => {
    expect(await render("")).not.toMatch(/Oscar|Pamela|P &amp; O|OscarPam/);
  });
});
