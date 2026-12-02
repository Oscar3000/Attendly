import { beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import { seedAdmin, seedOperatorOwner } from "./seed-admin";

beforeAll(() => {
  vi.stubEnv("ADMIN_PASSWORD", "correct-horse");
  vi.stubEnv("BETTER_AUTH_SECRET", "better-auth-test-secret-at-least-32-characters");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
});

const admin = { email: "Admin@Example.com", password: "correct-horse-battery", name: "Admin" };

describe("seedAdmin", () => {
  it("creates the user with a hashed credential password", async () => {
    await expect(seedAdmin(admin)).resolves.toBe("created");

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@example.com" },
      include: { accounts: true },
    });
    expect(user.name).toBe("Admin");
    expect(user.accounts).toEqual([expect.objectContaining({ providerId: "credential" })]);
    const hash = user.accounts[0]?.password;
    expect(hash).toBeTruthy();
    expect(hash).not.toContain(admin.password);
  });

  it("leaves an existing user and their password alone", async () => {
    await seedAdmin(admin);
    const before = await prisma.account.findFirstOrThrow();

    await expect(seedAdmin({ ...admin, password: "a-different-password" })).resolves.toBe("exists");

    expect(await prisma.user.count()).toBe(1);
    expect((await prisma.account.findFirstOrThrow()).password).toBe(before.password);
  });
});

describe("seedOperatorOwner (OPERATOR_EMAIL)", () => {
  it("makes the account the seed just created an owner", async () => {
    await seedAdmin(admin);
    await expect(seedOperatorOwner("admin@example.com")).resolves.toBe("promoted");
    expect((await prisma.user.findFirstOrThrow()).role).toBe("owner");
  });

  it("promotes an existing account, matching the email case-insensitively", async () => {
    await seedAdmin({ ...admin, email: "host@example.com" });
    await prisma.user.updateMany({ data: { role: "support" } });

    await expect(seedOperatorOwner("Host@Example.com")).resolves.toBe("promoted");
    expect((await prisma.user.findFirstOrThrow()).role).toBe("owner");
  });

  it("is idempotent", async () => {
    await seedAdmin(admin);
    await seedOperatorOwner(admin.email);
    await expect(seedOperatorOwner(admin.email)).resolves.toBe("already owner");
  });

  it("fails for an email with no account, creating nothing", async () => {
    await expect(seedOperatorOwner("nobody@example.com")).rejects.toThrow("No account");
    expect(await prisma.user.count()).toBe(0);
  });
});
