import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import { getAuth } from "@/server/auth/auth";
import type { OperatorRole } from "@/lib/operator-roles";
import type { Email } from "@/server/email/send-email";
import { staffRepo } from "@/server/repositories/staff.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { acceptStaffInvite } from "../../../staff-invite/[token]/actions";
import StaffInvitePage from "../../../staff-invite/[token]/page";
import { addStaff, revokeStaffInvite, setStaffRole } from "./actions";
import OperatorStaffPage from "./page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// The emails sent, instead of the console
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

async function signIn(email: string, role?: OperatorRole, name = "Test User") {
  browser.cookie = await sessionCookieFor(email);
  // Not the sign-up's verification email
  outbox.length = 0;
  return prisma.user.update({ where: { email }, data: { name, ...(role ? { role } : {}) } });
}

async function account(email: string, role?: OperatorRole, name = "Test User") {
  await getAuth().api.signUpEmail({ body: { email, password: "correct-horse-battery", name } });
  outbox.length = 0;
  return prisma.user.update({ where: { email }, data: role ? { role } : {} });
}

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const add = (email: string, role: string) => addStaff({}, form({ email, role }));
const setRole = (userId: string, role: string) => setStaffRole(userId, {}, form({ role }));

const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );

const roleOf = async (id: string) =>
  (await prisma.user.findUniqueOrThrow({ where: { id }, select: { role: true } })).role;

const actions = () =>
  prisma.operatorAction.findMany({
    orderBy: { createdAt: "asc" },
    select: { action: true, operatorId: true, role: true, targetId: true, metadata: true },
  });

describe("adding staff", () => {
  it("gives an existing account the role at once, records it and emails both sides", async () => {
    const owner = await signIn("owner@example.com", "owner", "Olu Owner");
    const ada = await account("ada@example.com", undefined, "Ada Lovelace");

    await expect(add(" ADA@example.com ", "admin")).resolves.toEqual({
      notice: "Ada Lovelace is now an admin.",
    });
    expect(await roleOf(ada.id)).toBe("admin");
    expect(await actions()).toEqual([
      {
        action: "staff.add",
        operatorId: owner.id,
        role: "owner",
        targetId: ada.id,
        metadata: { from: null, to: "admin" },
      },
    ]);
    expect(outbox.map((email) => [email.to, email.subject])).toEqual([
      ["ada@example.com", "You're now Admin on the Attendly staff"],
      ["owner@example.com", "Attendly staff change"],
    ]);
    expect(outbox[0]?.text).toContain("Olu Owner made you Admin");
  });

  it("refuses someone already on the staff, or banned", async () => {
    await signIn("owner@example.com", "owner");
    await account("ada@example.com", "support");
    const banned = await account("banned@example.com");
    await prisma.user.update({ where: { id: banned.id }, data: { banned: true } });

    expect((await add("ada@example.com", "support")).error).toContain("already a support");
    expect((await add("banned@example.com", "admin")).error).toContain("banned");
    expect(await roleOf(banned.id)).not.toBe("admin");
    expect(outbox).toEqual([]);
  });

  it("lists staff with roles, owners first, and leaves ordinary accounts out", async () => {
    await signIn("owner@example.com", "owner", "Olu Owner");
    await account("sam@example.com", "support", "Sam Support");
    await account("ada@example.com", "admin", "Ada Admin");
    await account("plain@example.com", undefined, "Plain Person");

    const html = renderToStaticMarkup(await OperatorStaffPage());
    expect(html).not.toContain("Plain Person");
    const order = ["Olu Owner", "Ada Admin", "Sam Support"].map((name) => html.indexOf(name));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain("(you)");
  });
});

describe("inviting", () => {
  it("invites an email with no account, and the link grants the role to that account", async () => {
    const owner = await signIn("owner@example.com", "owner", "Olu Owner");

    const state = await add("New@Example.com", "support");
    expect(state.notice).toContain("emailed them an invite");
    const token = state.inviteUrl!.split("/staff-invite/")[1]!;
    expect(outbox[0]).toMatchObject({ to: "new@example.com" });
    expect(outbox[0]?.text).toContain(state.inviteUrl);
    // Only the hash is stored
    expect(JSON.stringify(await prisma.staffInvite.findMany())).not.toContain(token);
    expect(renderToStaticMarkup(await OperatorStaffPage())).toContain("new@example.com");

    // Signed out, the invite page sends them to sign up and back
    browser.cookie = "";
    const signedOut = renderToStaticMarkup(
      await StaffInvitePage({ params: Promise.resolve({ token }) }),
    );
    expect(signedOut).toContain(
      `href="/signup?next=${encodeURIComponent(`/staff-invite/${token}`)}"`,
    );

    const invitee = await signIn("new@example.com", undefined, "Nia New");
    expect(await digestOf(acceptStaffInvite(token))).toContain("/dashboard/operator");
    expect(await roleOf(invitee.id)).toBe("support");
    expect((await actions()).at(-1)).toMatchObject({
      action: "staff.invite.accept",
      operatorId: invitee.id,
      role: "support",
      metadata: { invitedById: owner.id, from: null, to: "support" },
    });
    expect(outbox).toEqual([expect.objectContaining({ to: "owner@example.com" })]);
    expect(outbox[0]?.text).toContain("Nia New (new@example.com) accepted your invite");

    // It works once
    const used = renderToStaticMarkup(
      await StaffInvitePage({ params: Promise.resolve({ token }) }),
    );
    expect(used).toContain("already been used");
  });

  it("won't let another account use the link", async () => {
    await signIn("owner@example.com", "owner");
    const { inviteUrl } = await add("new@example.com", "admin");
    const token = inviteUrl!.split("/staff-invite/")[1]!;

    const other = await signIn("other@example.com");
    const page = renderToStaticMarkup(
      await StaffInvitePage({ params: Promise.resolve({ token }) }),
    );
    expect(page).toContain("Wrong account");
    expect(await digestOf(acceptStaffInvite(token))).toContain(`/staff-invite/${token}`);
    expect(await roleOf(other.id)).toBe("user");
    expect(await prisma.staffInvite.count({ where: { acceptedAt: { not: null } } })).toBe(0);
  });

  it("stops a revoked, replaced or expired link working", async () => {
    await signIn("owner@example.com", "owner");
    const first = (await add("new@example.com", "admin")).inviteUrl!.split("/staff-invite/")[1]!;
    const second = (await add("new@example.com", "support")).inviteUrl!.split("/staff-invite/")[1]!;
    expect((await staffRepo.findInvite(first))?.status).toBe("revoked");

    const [pending] = await staffRepo.listInvites();
    await revokeStaffInvite(pending!.id);
    expect((await staffRepo.findInvite(second))?.status).toBe("revoked");
    expect(await staffRepo.listInvites()).toEqual([]);
    expect((await actions()).map((row) => row.action)).toEqual([
      "staff.invite",
      "staff.invite",
      "staff.invite.revoke",
    ]);

    const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const third = (await add("new@example.com", "admin")).inviteUrl!.split("/staff-invite/")[1]!;
    expect((await staffRepo.findInvite(third, later))?.status).toBe("expired");
    expect(await staffRepo.findInvite("never-issued")).toBeUndefined();
  });
});

describe("changing roles", () => {
  it("changes and removes a role, recording and emailing each", async () => {
    const owner = await signIn("owner@example.com", "owner");
    const ada = await account("ada@example.com", "support", "Ada Lovelace");

    await expect(setRole(ada.id, "admin")).resolves.toEqual({});
    await expect(setRole(ada.id, "remove")).resolves.toEqual({});
    expect(await roleOf(ada.id)).toBe("user");
    expect(await actions()).toEqual([
      expect.objectContaining({
        action: "staff.change-role",
        operatorId: owner.id,
        metadata: { from: "support", to: "admin" },
      }),
      expect.objectContaining({
        action: "staff.remove",
        metadata: { from: "admin", to: null },
      }),
    ]);
    expect(outbox.filter((email) => email.to === "ada@example.com").map((e) => e.subject)).toEqual([
      "You're now Admin on the Attendly staff",
      "You're no longer on the Attendly staff",
    ]);
  });

  it("always keeps an owner: the last one can't demote themself", async () => {
    const owner = await signIn("owner@example.com", "owner");

    expect((await setRole(owner.id, "admin")).error).toContain("at least one owner");
    expect((await setRole(owner.id, "remove")).error).toContain("at least one owner");
    expect(await roleOf(owner.id)).toBe("owner");

    // With a second owner they can, and the page is closed to them afterwards
    await account("second@example.com", "owner");
    expect(await digestOf(setRole(owner.id, "admin"))).toContain("/dashboard/operator");
    expect(await roleOf(owner.id)).toBe("admin");
    expect(await digestOf(OperatorStaffPage())).toContain("404");
  });

  it("refuses two owners demoting each other at once from leaving none", async () => {
    const one = await account("one@example.com", "owner");
    const two = await account("two@example.com", "owner");
    const actor = (user: { id: string }) => ({ user, role: "owner" });

    const results = await Promise.allSettled([
      staffRepo.setRole(actor(one), two.id, "admin"),
      staffRepo.setRole(actor(two), one.id, "admin"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.user.count({ where: { id: { in: [one.id, two.id] }, role: "owner" } }),
    ).toBe(1);
  });
});

describe("who can manage staff", () => {
  it("is owners only: a 404 for admins and support", async () => {
    const target = await account("target@example.com", "support");
    for (const role of ["admin", "support"] as const) {
      await signIn(`${role}@example.com`, role);
      expect(await digestOf(OperatorStaffPage())).toContain("404");
      expect(await digestOf(add("x@example.com", "owner"))).toContain("404");
      expect(await digestOf(setRole(target.id, "owner"))).toContain("404");
    }
    expect(await roleOf(target.id)).toBe("support");
    expect(await prisma.staffInvite.count()).toBe(0);
  });
});
