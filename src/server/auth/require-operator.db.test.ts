import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/http/errors";
import { OPERATOR_ROLES, type OperatorRole } from "@/lib/operator-roles";
import { sessionCookieFor, stubAuthEnv } from "../../../tests/helpers/auth";
import { getAuth } from "./auth";
import { getOperator, requireOperator } from "./require-operator";

// Pages and actions read next/headers; each test sets the cookie it sends
let requestCookie = "";
vi.mock("next/headers", () => ({
  headers: async () => new Headers(requestCookie ? { cookie: requestCookie } : {}),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  requestCookie = "";
});

// Signs an account up and gives it a role; returns the request headers a route handler gets
async function signedIn(role?: OperatorRole, email = `${role ?? "plain"}@example.com`) {
  const cookie = await sessionCookieFor(email);
  if (role) await prisma.user.update({ where: { email }, data: { role } });
  return new Headers({ cookie });
}

describe("requireOperator in a route handler", () => {
  it("401 when signed out", async () => {
    await expect(requireOperator(undefined, new Headers())).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("404 for an ordinary account, with or without a permission", async () => {
    const headers = await signedIn();
    // Sign-up gives the plugin's default role
    expect((await prisma.user.findFirstOrThrow()).role).toBe("user");

    await expect(requireOperator(undefined, headers)).rejects.toBeInstanceOf(NotFoundError);
    await expect(requireOperator({ audit: ["read"] }, headers)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("404 for an account made before roles existed (role is null)", async () => {
    const headers = await signedIn();
    await prisma.user.updateMany({ data: { role: null } });
    await expect(requireOperator(undefined, headers)).rejects.toBeInstanceOf(NotFoundError);
  });

  it.each(OPERATOR_ROLES)("lets %s in without a permission, and returns the role", async (role) => {
    const headers = await signedIn(role);
    await expect(requireOperator(undefined, headers)).resolves.toMatchObject({
      role,
      user: { email: `${role}@example.com` },
    });
  });

  it.each([
    ["owner", { staff: ["manage"] }, true],
    ["admin", { staff: ["manage"] }, false],
    ["support", { staff: ["manage"] }, false],
    ["owner", { user: ["ban"] }, true],
    ["admin", { user: ["ban"] }, true],
    ["support", { user: ["ban"] }, false],
    ["owner", { report: ["resolve"] }, true],
    ["admin", { report: ["resolve"] }, true],
    ["support", { report: ["resolve"] }, true],
  ] as const)("%s with %o: allowed %s, otherwise 403", async (role, permission, allowed) => {
    const headers = await signedIn(role);
    const result = requireOperator(permission, headers);
    if (allowed) await expect(result).resolves.toMatchObject({ role });
    else await expect(result).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("follows a role change on the next request (the role is read from the database)", async () => {
    const headers = await signedIn("support");
    await expect(requireOperator({ user: ["ban"] }, headers)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    await prisma.user.updateMany({ data: { role: "admin" } });
    await expect(requireOperator({ user: ["ban"] }, headers)).resolves.toMatchObject({
      role: "admin",
    });

    await prisma.user.updateMany({ data: { role: "user" } });
    await expect(requireOperator(undefined, headers)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("requireOperator in a page or server action (no headers passed)", () => {
  it("redirects to /login when signed out", async () => {
    await expect(requireOperator()).rejects.toMatchObject({
      digest: expect.stringContaining("/login"),
    });
  });

  it("renders a 404 for an ordinary account and for a missing permission", async () => {
    requestCookie = (await signedIn()).get("cookie")!;
    await expect(requireOperator()).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });

    requestCookie = (await signedIn("support")).get("cookie")!;
    await expect(requireOperator({ vendor: ["verify"] })).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });

  it("returns the operator", async () => {
    requestCookie = (await signedIn("admin")).get("cookie")!;
    await expect(requireOperator({ vendor: ["verify"] })).resolves.toMatchObject({
      role: "admin",
    });
  });
});

describe("getOperator", () => {
  it("is null when signed out or for an ordinary account", async () => {
    await expect(getOperator(new Headers())).resolves.toBeNull();
    await expect(getOperator(await signedIn())).resolves.toBeNull();
  });

  it("returns the operator and role, through next/headers too", async () => {
    const headers = await signedIn("support");
    await expect(getOperator(headers)).resolves.toMatchObject({ role: "support" });
    requestCookie = headers.get("cookie")!;
    await expect(getOperator()).resolves.toMatchObject({ role: "support" });
  });
});

// The plugin enforces the same roles on its own endpoints (/api/auth/admin/*)
describe("the admin plugin's endpoints", () => {
  it("stop an operator impersonating another operator, even the owner", async () => {
    const owner = await signedIn("owner");
    await signedIn("admin");
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@example.com" },
    });

    await expect(
      getAuth().api.impersonateUser({ body: { userId: adminUser.id }, headers: owner }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("let an admin impersonate an ordinary account", async () => {
    const admin = await signedIn("admin");
    await signedIn();
    const plain = await prisma.user.findUniqueOrThrow({ where: { email: "plain@example.com" } });

    await getAuth().api.impersonateUser({ body: { userId: plain.id }, headers: admin });

    const session = await prisma.session.findFirstOrThrow({
      where: { userId: plain.id, impersonatedBy: { not: null } },
    });
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@example.com" },
    });
    expect(session.impersonatedBy).toBe(adminUser.id);
  });

  it("refuse ban to support and list-users to an ordinary account", async () => {
    const support = await signedIn("support");
    const plainHeaders = await signedIn();
    const plain = await prisma.user.findUniqueOrThrow({ where: { email: "plain@example.com" } });

    await expect(
      getAuth().api.banUser({ body: { userId: plain.id }, headers: support }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      getAuth().api.listUsers({ query: {}, headers: plainHeaders }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(getAuth().api.listUsers({ query: {}, headers: support })).resolves.toMatchObject({
      total: 2,
    });
  });
});
