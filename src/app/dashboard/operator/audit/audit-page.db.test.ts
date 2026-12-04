import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OperatorTargetType } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { OperatorRole } from "@/lib/operator-roles";
import { recordOperatorAction } from "@/server/operator/audit";
import { auditTargetHref, operatorAuditRepo } from "@/server/repositories/operator-audit.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import OperatorAuditPage from "./page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

async function signIn(email: string, role?: OperatorRole, name = "Test User") {
  browser.cookie = await sessionCookieFor(email);
  return prisma.user.update({ where: { email }, data: { name, ...(role ? { role } : {}) } });
}

// An audit row at a given time
async function record(
  operator: { id: string },
  role: string,
  action: `${string}.${string}`,
  targetType: OperatorTargetType,
  targetId: string,
  createdAt: Date,
  extra: { note?: string; metadata?: Record<string, string | null> } = {},
) {
  const row = await recordOperatorAction(
    prisma,
    { user: operator, role },
    {
      targetType,
      targetId,
      action,
      ...extra,
    },
  );
  await prisma.operatorAction.update({ where: { id: row.id }, data: { createdAt } });
}

const render = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await OperatorAuditPage({ searchParams: Promise.resolve(params) }));

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("the audit page", () => {
  it("lists actions newest first, linking each to its target", async () => {
    const admin = await signIn("admin@example.com", "admin", "Ada Admin");
    await record(admin, "admin", "user.ban", "USER", "user-1", new Date("2026-11-01T09:00:00Z"), {
      note: "Fake listings",
      metadata: { expiresAt: null, sessionsEnded: "2" },
    });
    await record(
      admin,
      "admin",
      "vendor.verify",
      "VENDOR",
      "vendor-1",
      new Date("2026-11-02T09:00:00Z"),
    );

    const html = await render();
    expect(html).toContain("2 actions");
    // The table, not the Action filter's options
    const body = html.slice(html.indexOf("<tbody>"));
    expect(body.indexOf("vendor.verify")).toBeLessThan(body.indexOf("user.ban"));
    expect(html).toContain('href="/dashboard/operator/users/user-1"');
    // Vendors open their console page (T-813)
    expect(html).toContain('href="/dashboard/operator/vendors/vendor-1"');
    expect(html).toContain("Fake listings");
    expect(html).toContain("sessionsEnded: 2");
    expect(html).not.toContain("expiresAt");
    expect(html).toContain("1 Nov 2026, 09:00");
  });

  it("is open to support, read-only, and a 404 for an ordinary account", async () => {
    const support = await signIn("support@example.com", "support");
    await record(support, "support", "report.resolve", "REPORT", "r-1", new Date());
    const html = await render();
    expect(html).toContain("report.resolve");
    // Read-only: the filter form's button is the only one
    expect(html.match(/<button/g)).toHaveLength(1);

    await signIn("plain@example.com");
    expect(await digestOf(render())).toContain("404");
  });

  it("keeps a deleted operator's rows", async () => {
    const admin = await signIn("admin@example.com", "admin");
    await record(admin, "admin", "user.ban", "USER", "user-1", new Date());
    await signIn("owner@example.com", "owner");
    await prisma.user.delete({ where: { id: admin.id } });

    const html = await render();
    expect(html).toContain("Deleted account");
    expect(html).toContain("user.ban");
  });
});

describe("filtering", () => {
  it("by operator, target type, action and an inclusive UTC date range", async () => {
    const owner = await signIn("owner@example.com", "owner", "Olu Owner");
    const admin = await signIn("admin@example.com", "admin", "Ada Admin");
    await record(owner, "owner", "staff.add", "STAFF", admin.id, new Date("2026-10-31T23:59:00Z"));
    await record(admin, "admin", "user.ban", "USER", "u1", new Date("2026-11-01T00:00:00Z"));
    await record(admin, "admin", "user.unban", "USER", "u1", new Date("2026-11-03T23:59:00Z"));
    await record(admin, "admin", "user.ban", "USER", "u2", new Date("2026-11-04T00:00:00Z"));

    const actions = async (filters: Parameters<typeof operatorAuditRepo.search>[0]) =>
      (await operatorAuditRepo.search(filters, 1)).rows.map(
        (row) => `${row.action}:${row.targetId}`,
      );

    expect(await actions({ operatorId: owner.id })).toEqual([`staff.add:${admin.id}`]);
    expect(await actions({ targetType: "USER", action: "user.ban" })).toEqual([
      "user.ban:u2",
      "user.ban:u1",
    ]);
    expect(
      await actions({
        from: new Date("2026-11-01T00:00:00Z"),
        to: new Date("2026-11-03T00:00:00Z"),
      }),
    ).toEqual(["user.unban:u1", "user.ban:u1"]);

    // The page reads the same filters from the URL, ignoring ones that aren't valid
    browser.cookie = await sessionCookieFor("support@example.com");
    await prisma.user.update({
      where: { email: "support@example.com" },
      data: { role: "support" },
    });
    const html = await render({ type: "STAFF", from: "not-a-date" });
    expect(html).toContain("1 action");
    expect(html).toContain("staff.add");
    expect(html).toContain('href="/dashboard/operator/audit"'); // Clear
    // Every operator who has acted can be chosen, and every recorded action
    expect(html).toContain("Olu Owner (owner@example.com)");
    expect(html).toContain('<option value="user.unban">');
  });

  it("pages ten at a time, keeping the filters in the page links", async () => {
    const admin = await signIn("admin@example.com", "admin");
    for (let n = 0; n < 12; n++) {
      await record(admin, "admin", "user.ban", "USER", `u${n}`, new Date(Date.UTC(2026, 10, 1, n)));
    }

    const html = await render({ action: "user.ban", page: "2" });
    expect(html).toContain("Page 2 of 2");
    expect(html).toContain('href="/dashboard/operator/audit?action=user.ban&amp;page=1"');
    expect((await operatorAuditRepo.search({}, 99)).page).toBe(2);
  });
});

describe("auditTargetHref", () => {
  it("opens accounts, the Staff page for invites, the Placements page and a report", () => {
    expect(auditTargetHref({ targetType: "USER", targetId: "u1", action: "user.ban" })).toBe(
      "/dashboard/operator/users/u1",
    );
    expect(auditTargetHref({ targetType: "STAFF", targetId: "u1", action: "staff.add" })).toBe(
      "/dashboard/operator/users/u1",
    );
    expect(auditTargetHref({ targetType: "STAFF", targetId: "i1", action: "staff.invite" })).toBe(
      "/dashboard/operator/staff",
    );
    // Placements open their page (T-809), where they're listed by month
    expect(
      auditTargetHref({ targetType: "PLACEMENT", targetId: "p1", action: "placement.create" }),
    ).toBe("/dashboard/operator/placements");
    expect(
      auditTargetHref({ targetType: "REPORT", targetId: "r1", action: "report.resolve" }),
    ).toBe("/dashboard/operator/reports?id=r1");
    // A review is on its vendor's console page (T-817c)
    expect(
      auditTargetHref({
        targetType: "REVIEW",
        targetId: "rv1",
        action: "review.hide",
        metadata: { vendorId: "vd1" },
      }),
    ).toBe("/dashboard/operator/vendors/vd1#review-rv1");
    expect(
      auditTargetHref({ targetType: "REVIEW", targetId: "rv1", action: "review.hide" }),
    ).toBeNull();
  });
});
