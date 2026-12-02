import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import type { Operator } from "@/server/auth/require-operator";
import { sessionCookieFor, stubAuthEnv } from "../../../tests/helpers/auth";
import { recordOperatorAction } from "./audit";

beforeAll(() => {
  stubAuthEnv();
});

// An admin, as requireOperator() returns them
async function anAdmin(): Promise<Operator> {
  await sessionCookieFor("admin@example.com");
  const user = await prisma.user.update({
    where: { email: "admin@example.com" },
    data: { role: "admin" },
  });
  return { user: { ...user, role: user.role ?? undefined, banned: false }, role: "admin" };
}

describe("recordOperatorAction", () => {
  it("records who did what to which target, with the role they had", async () => {
    const operator = await anAdmin();

    const row = await recordOperatorAction(prisma, operator, {
      targetType: "USER",
      targetId: "user-1",
      action: "user.ban",
      note: "  Spam  ",
      metadata: { reason: "Spam", expiresAt: null },
    });

    expect(row).toMatchObject({
      operatorId: operator.user.id,
      role: "admin",
      targetType: "USER",
      targetId: "user-1",
      action: "user.ban",
      note: "Spam",
      metadata: { reason: "Spam", expiresAt: null },
    });
  });

  it("stores no note for a blank one, and empty metadata by default", async () => {
    const row = await recordOperatorAction(prisma, await anAdmin(), {
      targetType: "VENDOR",
      targetId: "vendor-1",
      action: "vendor.verify",
      note: "   ",
    });
    expect(row.note).toBeNull();
    expect(row.metadata).toEqual({});
  });

  it("keeps the role at the time when the operator's role changes later", async () => {
    const operator = await anAdmin();
    await recordOperatorAction(prisma, operator, {
      targetType: "PLACEMENT",
      targetId: "placement-1",
      action: "placement.grant",
    });
    await prisma.user.update({ where: { id: operator.user.id }, data: { role: "user" } });

    expect((await prisma.operatorAction.findFirstOrThrow()).role).toBe("admin");
  });

  it("is rolled back with the transaction it's part of", async () => {
    const operator = await anAdmin();

    await expect(
      prisma.$transaction(async (tx) => {
        await recordOperatorAction(tx, operator, {
          targetType: "USER",
          targetId: operator.user.id,
          action: "user.ban",
        });
        throw new Error("the change failed");
      }),
    ).rejects.toThrow("the change failed");

    expect(await prisma.operatorAction.count()).toBe(0);
  });

  it("outlives the operator's account: the row stays, the operator goes null", async () => {
    const operator = await anAdmin();
    await recordOperatorAction(prisma, operator, {
      targetType: "REPORT",
      targetId: "report-1",
      action: "report.resolve",
    });

    await prisma.user.delete({ where: { id: operator.user.id } });

    expect(await prisma.operatorAction.findFirstOrThrow()).toMatchObject({
      operatorId: null,
      role: "admin",
      action: "report.resolve",
    });
  });
});
