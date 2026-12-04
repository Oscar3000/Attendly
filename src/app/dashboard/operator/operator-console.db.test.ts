import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import type { OperatorRole } from "@/lib/operator-roles";
import { sessionCookieFor, stubAuthEnv } from "../../../../tests/helpers/auth";
import { AppHeader } from "@/components/admin/app-header";
import { ConsoleNav } from "@/components/operator/console-nav";
import OperatorLayout from "./layout";
import OperatorOverviewPage from "./page";

// Pages read the session through next/headers; each test sets the cookie it sends
let requestCookie = "";
let pathname = "/dashboard/operator";
vi.mock("next/headers", () => ({
  headers: async () => new Headers(requestCookie ? { cookie: requestCookie } : {}),
}));
// The console nav reads the path to mark the current section
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => pathname,
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  requestCookie = "";
  pathname = "/dashboard/operator";
});

async function signIn(role?: OperatorRole) {
  const email = `${role ?? "plain"}@example.com`;
  requestCookie = await sessionCookieFor(email);
  if (role) await prisma.user.update({ where: { email }, data: { role } });
}

const html = async (element: Promise<React.ReactElement>) => renderToStaticMarkup(await element);

describe("the console layout", () => {
  it("sends a signed-out visitor to /login", async () => {
    await expect(OperatorLayout({ children: null })).rejects.toMatchObject({
      digest: expect.stringContaining("/login"),
    });
  });

  it("is a 404 for an ordinary account", async () => {
    await signIn();
    await expect(OperatorLayout({ children: null })).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
    await expect(OperatorOverviewPage()).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });

  it("shows an operator the console header, their role and the sections that exist", async () => {
    await signIn("support");
    const page = await html(OperatorLayout({ children: "content" }));

    expect(page).toContain("OPERATOR");
    expect(page).toContain("Test User · support");
    expect(page).toContain('href="/dashboard"');
    expect(page).toContain("Leave console");
    expect(page).toContain('aria-current="page"');
    expect(page).toContain("Overview");
    // Users (T-703), Vendors (T-813), Placements (T-809), Reports (T-707) and Audit (T-705) are
    // open to support; Verifications (T-806) are for those who verify, Staff (T-704) is owner only
    expect(page).toContain('href="/dashboard/operator/users"');
    expect(page).toContain('href="/dashboard/operator/vendors"');
    expect(page).toContain('href="/dashboard/operator/placements"');
    expect(page).toContain('href="/dashboard/operator/reports"');
    expect(page).toContain('href="/dashboard/operator/audit"');
    for (const hidden of ["Verifications", "Staff"]) {
      expect(page).not.toContain(`>${hidden}<`);
    }
    expect(page).toContain("content");
  });

  it("shows an owner the Staff section", async () => {
    await signIn("owner");
    expect(await html(OperatorLayout({ children: "content" }))).toContain(
      'href="/dashboard/operator/staff"',
    );
  });
});

describe("the Overview page", () => {
  it.each(["owner", "admin", "support"] as const)("tells the %s their role", async (role) => {
    await signIn(role);
    const page = await html(OperatorOverviewPage());

    expect(page).toContain("Your role is");
    expect(page).toContain(">You<");
    // Every role is described
    for (const label of ["Owner", "Admin", "Support"]) expect(page).toContain(`>${label}<`);
    // And the platform numbers (T-706), for every role
    expect(page).toContain("LAST 30 DAYS");
    const labels = ["Sign-ups", "Events created", "Invitations", "Replies", "Check-ins"];
    for (const label of [...labels, "Inquiries", "Placement revenue"]) {
      expect(page).toContain(`>${label}<`);
    }
    // Vendors as they stand, each status linking to its filtered list
    expect(page).toContain("VENDORS NOW");
    expect(page).toContain('href="/dashboard/operator/vendors?status=PENDING_REVIEW"');
    expect(page).toContain("₦0");
    expect(page).toContain(">Active placements<");
  });
});

describe("the app header's Operator link", () => {
  it("shows for an operator", async () => {
    await signIn("admin");
    expect(await html(AppHeader())).toContain('href="/dashboard/operator"');
  });

  it("doesn't show for an ordinary account", async () => {
    await signIn();
    const header = await html(AppHeader());
    expect(header).toContain("Account");
    expect(header).not.toContain("/dashboard/operator");
  });
});

describe("ConsoleNav", () => {
  const sections = [
    { href: "/dashboard/operator", label: "Overview" },
    { href: "/dashboard/operator/users", label: "Users" },
  ];
  const current = (path: string) => {
    pathname = path;
    return renderToStaticMarkup(createElement(ConsoleNav, { sections }))
      .split("<a ")
      .filter((link) => link.includes('aria-current="page"'))
      .map((link) => link.match(/>([^<]+)</)?.[1]);
  };

  it("marks only the current section, keeping it current on sub-pages", () => {
    expect(current("/dashboard/operator")).toEqual(["Overview"]);
    expect(current("/dashboard/operator/users")).toEqual(["Users"]);
    expect(current("/dashboard/operator/users/abc")).toEqual(["Users"]);
    // A path that only starts with a section's href isn't in it
    expect(current("/dashboard/operator/usersx")).toEqual(["Overview"]);
  });
});
