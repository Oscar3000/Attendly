import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import { getAuth } from "@/server/auth/auth";
import type { OperatorRole } from "@/lib/operator-roles";
import { eventRepo } from "@/server/repositories/event.repo";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { getImpersonation } from "@/server/operator/user-access";
import { ImpersonationBanner } from "@/components/admin/impersonation-banner";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { banUser, endImpersonation, impersonateUser, unbanUser } from "./actions";
import OperatorUsersPage from "./page";
import OperatorUserPage from "./[userId]/page";

// The request's cookies. (Cookies a server action sets don't reach the test: Better Auth writes
// them through the real next/headers, which only works inside Next)
const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

// Signs an account up (as `role`, if given) and makes it the one sending requests
async function signIn(email: string, role?: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  const user = await prisma.user.update({
    where: { email },
    data: role ? { role } : {},
  });
  return user;
}

async function account(email: string, name = "Test User") {
  await getAuth().api.signUpEmail({
    body: { email, password: "correct-horse-battery", name },
  });
  return prisma.user.findUniqueOrThrow({ where: { email } });
}

const ban = (userId: string, fields: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return banUser(userId, {}, form);
};

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

describe("searching accounts", () => {
  it("matches part of the email or the name, ignoring case, newest first", async () => {
    const ada = await account("ada@example.com", "Ada Lovelace");
    await account("grace@navy.example", "Grace Hopper");
    await account("alan@example.com", "Alan Turing");
    await eventRepo.create(ada.id, {
      slug: "ada",
      type: "WEDDING",
      title: "Ada's wedding",
      date: new Date("2027-05-23T14:00:00Z"),
      timezone: "Europe/London",
    });

    const byEmail = await operatorUserRepo.search({ search: "NAVY", page: 1 });
    expect(byEmail.users.map((user) => user.name)).toEqual(["Grace Hopper"]);

    const byName = await operatorUserRepo.search({ search: "lovelace", page: 1 });
    expect(byName.users).toEqual([
      expect.objectContaining({ email: "ada@example.com", events: 1, role: "user", banned: false }),
    ]);

    const all = await operatorUserRepo.search({ search: "  ", page: 1 });
    expect(all.total).toBe(3);
    expect(all.users[0]?.name).toBe("Alan Turing");
  });

  it("pages ten at a time, clamping a page past the end", async () => {
    for (let n = 0; n < 12; n++) await account(`user${n}@example.com`);

    const second = await operatorUserRepo.search({ page: 2 });
    expect(second).toMatchObject({ total: 12, page: 2, pageCount: 2 });
    expect(second.users).toHaveLength(2);
    expect((await operatorUserRepo.search({ page: 99 })).page).toBe(2);
  });

  it("renders for support, linking each account", async () => {
    const plain = await account("plain@example.com", "Plain Person");
    await signIn("support@example.com", "support");

    const html = renderToStaticMarkup(
      await OperatorUsersPage({ searchParams: Promise.resolve({ q: "plain" }) }),
    );
    expect(html).toContain("Plain Person");
    expect(html).toContain(`href="/dashboard/operator/users/${plain.id}"`);
    expect(html).toContain("1 account matching");
  });

  it("is a 404 for an ordinary account", async () => {
    await signIn("plain@example.com");
    expect(await digestOf(OperatorUsersPage({ searchParams: Promise.resolve({}) }))).toContain(
      "404",
    );
  });
});

describe("banning", () => {
  it("bans with a reason and expiry, signs the account out everywhere, and records it", async () => {
    const target = await account("target@example.com");
    await getAuth().api.signInEmail({
      body: { email: "target@example.com", password: "correct-horse-battery" },
    });
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(2);
    const admin = await signIn("admin@example.com", "admin");

    await expect(ban(target.id, { reason: "  Fake listings ", until: "7" })).resolves.toEqual({});

    const banned = await operatorUserRepo.findById(target.id);
    expect(banned).toMatchObject({ banned: true, banReason: "Fake listings", sessions: 0 });
    const days = (banned!.banExpires!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
    expect(await prisma.operatorAction.findFirstOrThrow()).toMatchObject({
      operatorId: admin.id,
      role: "admin",
      targetType: "USER",
      targetId: target.id,
      action: "user.ban",
      note: "Fake listings",
      metadata: { sessionsEnded: 2 },
    });
  });

  it("refuses the banned account's sign-in with the reason, then lets it in once lifted", async () => {
    const target = await account("target@example.com");
    const admin = await signIn("admin@example.com", "admin");
    await ban(target.id, { reason: "Fake listings", until: "indefinitely" });
    const signInTarget = () =>
      getAuth().api.signInEmail({
        body: { email: "target@example.com", password: "correct-horse-battery" },
      });

    await expect(signInTarget()).rejects.toMatchObject({
      body: { code: "BANNED_USER", message: "This account is suspended. Reason: Fake listings" },
    });

    await unbanUser(target.id);
    await expect(signInTarget()).resolves.toBeTruthy();
    expect(
      await prisma.operatorAction.findMany({
        orderBy: { createdAt: "asc" },
        select: { action: true, operatorId: true, metadata: true },
      }),
    ).toEqual([
      expect.objectContaining({ action: "user.ban" }),
      { action: "user.unban", operatorId: admin.id, metadata: { previousReason: "Fake listings" } },
    ]);
  });

  it("needs a reason", async () => {
    const target = await account("target@example.com");
    await signIn("admin@example.com", "admin");

    const state = await ban(target.id, { reason: "   ", until: "7" });
    expect(state.error).toContain("Give a reason");
    expect((await operatorUserRepo.findById(target.id))?.banned).toBe(false);
  });

  it("won't ban yourself or another operator", async () => {
    const owner = await account("owner@example.com");
    await prisma.user.update({ where: { id: owner.id }, data: { role: "owner" } });
    const admin = await signIn("admin@example.com", "admin");

    expect((await ban(owner.id, { reason: "x", until: "7" })).error).toContain("Staff accounts");
    expect((await ban(admin.id, { reason: "x", until: "7" })).error).toContain("your own account");
    expect(await prisma.operatorAction.count()).toBe(0);
  });

  it("is a 404 for support, who sees the account without the controls", async () => {
    const target = await account("target@example.com", "Target Person");
    await signIn("support@example.com", "support");

    expect(await digestOf(ban(target.id, { reason: "x", until: "7" }))).toContain("404");
    expect(await digestOf(unbanUser(target.id))).toContain("404");
    expect(await digestOf(impersonateUser(target.id))).toContain("404");

    const html = renderToStaticMarkup(
      await OperatorUserPage({ params: Promise.resolve({ userId: target.id }) }),
    );
    expect(html).toContain("Target Person");
    expect(html).not.toContain("Ban this account");
    expect(html).not.toContain("Sign in as");
    expect((await operatorUserRepo.findById(target.id))?.banned).toBe(false);
  });

  it("shows admins both controls on an ordinary account", async () => {
    const target = await account("target@example.com", "Target Person");
    await signIn("admin@example.com", "admin");

    const html = renderToStaticMarkup(
      await OperatorUserPage({ params: Promise.resolve({ userId: target.id }) }),
    );
    expect(html).toContain("Ban this account");
    expect(html).toContain("Sign in as Target Person");
  });

  it("treats an expired ban as no ban", async () => {
    const target = await account("target@example.com");
    await prisma.user.update({
      where: { id: target.id },
      data: { banned: true, banReason: "Old", banExpires: new Date(Date.now() - 1000) },
    });
    expect(await operatorUserRepo.findById(target.id)).toMatchObject({
      banned: false,
      banReason: null,
    });
  });
});

describe("impersonating", () => {
  it("starts an hour-long session as the account and records it", async () => {
    const target = await account("target@example.com", "Target Person");
    const admin = await signIn("admin@example.com", "admin");

    expect(await digestOf(impersonateUser(target.id))).toContain("/dashboard");

    const session = await prisma.session.findFirstOrThrow({
      where: { userId: target.id, impersonatedBy: admin.id },
    });
    const minutes = (session.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(59);
    expect(minutes).toBeLessThanOrEqual(60);
    expect(await prisma.operatorAction.findFirstOrThrow()).toMatchObject({
      action: "user.impersonate.start",
      operatorId: admin.id,
      role: "admin",
      targetId: target.id,
    });
  });

  it("shows the banner while it lasts, and End goes back to the operator and records it", async () => {
    const target = await account("target@example.com", "Target Person");
    const admin = await signIn("admin@example.com", "admin");
    const adminCookie = browser.cookie;
    // The cookies the browser holds after starting: the plugin's own call, for its Set-Cookie
    const { headers } = await getAuth().api.impersonateUser({
      body: { userId: target.id },
      headers: new Headers({ cookie: adminCookie }),
      returnHeaders: true,
    });
    // It clears the session cookie before setting the new one: the last of each name counts
    const jar = new Map(
      headers
        .getSetCookie()
        .map((cookie) => cookie.split(";")[0]!.split(/=(.*)/s, 2) as [string, string]),
    );
    browser.cookie = [...jar]
      .filter(([, value]) => value)
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");

    expect(await getImpersonation()).toMatchObject({
      user: { id: target.id },
      impersonatedBy: admin.id,
      minutesLeft: 60,
    });
    const banner = renderToStaticMarkup(await ImpersonationBanner());
    expect(banner).toContain("signed in as Target Person");
    expect(banner).toContain("60 min");
    expect(banner).toContain("End now");

    expect(await digestOf(endImpersonation())).toContain(`/dashboard/operator/users/${target.id}`);
    // The impersonation session is gone; the operator's own one is still there
    expect(await prisma.session.count({ where: { impersonatedBy: { not: null } } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: admin.id } })).toBe(1);
    expect(await prisma.operatorAction.findFirstOrThrow()).toMatchObject({
      action: "user.impersonate.end",
      operatorId: admin.id,
      role: "admin",
      targetId: target.id,
    });
  });

  it("shows no banner on an ordinary session", async () => {
    await signIn("plain@example.com");
    expect(renderToStaticMarkup(await ImpersonationBanner())).toBe("");
  });

  it("won't impersonate another operator, a banned account or yourself", async () => {
    const support = await account("support@example.com");
    await prisma.user.update({ where: { id: support.id }, data: { role: "support" } });
    const banned = await account("banned@example.com");
    await prisma.user.update({ where: { id: banned.id }, data: { banned: true } });
    const owner = await signIn("owner@example.com", "owner");

    for (const id of [support.id, banned.id, owner.id]) {
      expect(await digestOf(impersonateUser(id))).toContain("404");
    }
    expect(await prisma.session.count({ where: { impersonatedBy: { not: null } } })).toBe(0);
    expect(await prisma.operatorAction.count()).toBe(0);
  });
});
