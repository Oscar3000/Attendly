import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorStatus } from "@prisma/client";
import type { OperatorRole } from "@/lib/operator-roles";
import { addMonths, monthKeyOf, monthRange } from "@/lib/placement-months";
import { placementPrice } from "@/lib/placement-pricing";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as orders from "./route";
import * as order from "./[id]/route";
import VendorPromotePage from "../../../dashboard/vendor/promote/page";
import PlacementsPage from "../../../dashboard/operator/placements/page";
import {
  cancelPlacementOrder,
  confirmPlacementOrder,
} from "../../../dashboard/operator/placements/actions";
import { suspendVendor } from "../../../dashboard/operator/vendors/actions";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor/promote",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
const outbox = vi.hoisted(() => [] as Email[]);
vi.mock("@/server/email/send-email", () => ({
  canSendEmail: () => true,
  sendEmail: async (email: Email) => {
    outbox.push(email);
  },
}));

const BANK = {
  PLACEMENT_BANK_NAME: "Example Bank",
  PLACEMENT_BANK_ACCOUNT_NAME: "Attendly Ltd",
  PLACEMENT_BANK_ACCOUNT_NUMBER: "0123456789",
};

function stubBank() {
  for (const [name, value] of Object.entries(BANK)) vi.stubEnv(name, value);
}

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
  outbox.length = 0;
  stubAuthEnv();
  stubBank();
});

const PRICE = placementPrice("NGN")!;
const thisMonth = () => monthKeyOf(new Date());

// Signs the vendor in and gives them a profile in the given status
async function vendor(slug = "mama-t", status: VendorStatus = "PUBLISHED"): Promise<VendorProfile> {
  browser.cookie = await sessionCookieFor(`${slug}@example.com`);
  const user = await prisma.user.findUniqueOrThrow({ where: { email: `${slug}@example.com` } });
  const profile = await vendorRepo.create(user.id, {
    slug,
    businessName: `${slug} Kitchen`,
    businessKind: "SOLE_TRADER",
    category: "CATERING",
    secondaryCategories: ["CAKE_DESSERTS"],
    description: "Jollof for 500.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, {
    status,
    verifiedAt: status === "DRAFT" ? null : new Date(),
    publishedAt: status === "PUBLISHED" ? new Date() : null,
  }))!;
}

async function operator(email: string, role: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  return prisma.user.update({ where: { email }, data: { role } });
}

const placeOrder = (body: unknown) =>
  orders.POST(
    new NextRequest("http://localhost/api/vendor/placement-orders", {
      method: "POST",
      headers: { cookie: browser.cookie },
      body: JSON.stringify(body),
    }),
    undefined as never,
  );

const cancelOrder = (id: string) =>
  order.DELETE(
    new NextRequest(`http://localhost/api/vendor/placement-orders/${id}`, {
      method: "DELETE",
      headers: { cookie: browser.cookie },
    }),
    { params: Promise.resolve({ id }) },
  );

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const renderPromote = async () =>
  renderToStaticMarkup(createElement(ReduxProvider, null, await VendorPromotePage()));

describe("ordering placement months", () => {
  it("creates an order awaiting payment and emails the vendor and the staff who confirm", async () => {
    await operator("admin@example.com", "admin");
    await operator("support@example.com", "support");
    const mama = await vendor();
    // Sign-ups send verification emails; only the order's count here
    outbox.length = 0;

    const response = await placeOrder({ category: "CATERING", months: 2 });
    expect(response.status).toBe(201);
    const { order: created } = (await response.json()) as {
      order: { id: string; reference: string; amount: number; status: string };
    };
    expect(created).toMatchObject({ amount: 2 * PRICE, status: "AWAITING_PAYMENT" });
    expect(created.reference).toMatch(/^ATT-[2-9A-Z]{6}$/);
    expect(
      await prisma.placementOrder.findUniqueOrThrow({ where: { id: created.id } }),
    ).toMatchObject({
      vendorId: mama.id,
      category: "CATERING",
      months: 2,
      monthlyPrice: PRICE,
      currency: "NGN",
    });
    // Nothing is placed until the payment is confirmed
    expect(await prisma.vendorPlacement.count()).toBe(0);

    expect(outbox.map(({ to }) => to).sort()).toEqual(["admin@example.com", "mama-t@example.com"]);
    const instructions = outbox.find(({ to }) => to === "mama-t@example.com")!;
    expect(instructions.text).toContain(created.reference);
    expect(instructions.text).toContain("0123456789");
    expect(instructions.text).toContain("₦50,000");

    const html = await renderPromote();
    expect(html).toContain("Pay by bank transfer");
    expect(html).toContain(created.reference);
    expect(html).toContain("Attendly Ltd");
  });

  it("allows one order waiting for payment at a time", async () => {
    await vendor();
    expect((await placeOrder({ category: "CATERING", months: 1 })).status).toBe(201);
    const second = await placeOrder({ category: "CAKE_DESSERTS", months: 1 });
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: expect.stringMatching(/already have an order/) });
  });

  it("allows a new order once the last one's instructions expired", async () => {
    const mama = await vendor();
    await prisma.placementOrder.create({
      data: {
        vendorId: mama.id,
        reference: "ATT-OLD111",
        category: "CATERING",
        months: 1,
        monthlyPrice: PRICE,
        amount: PRICE,
        currency: "NGN",
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect((await placeOrder({ category: "CATERING", months: 1 })).status).toBe(201);
    expect(await renderPromote()).toContain("Expired");
  });

  it.each([
    ["a category that isn't theirs", { category: "DJ_MUSIC", months: 1 }, 409],
    ["Other", { category: "OTHER", months: 1 }, 400],
    ["no months", { category: "CATERING", months: 0 }, 400],
    ["too many months", { category: "CATERING", months: 7 }, 400],
  ])("refuses %s", async (_case, body, status) => {
    await vendor();
    expect((await placeOrder(body)).status).toBe(status);
    expect(await prisma.placementOrder.count()).toBe(0);
  });

  it("is for verified vendors only", async () => {
    await vendor("drafty", "DRAFT");
    expect((await placeOrder({ category: "CATERING", months: 1 })).status).toBe(403);
    expect(await renderPromote()).toContain("Placements are for verified vendors");
  });

  it("isn't on sale without the bank account", async () => {
    vi.unstubAllEnvs();
    stubAuthEnv();
    await vendor();
    expect((await placeOrder({ category: "CATERING", months: 1 })).status).toBe(409);
    expect(await renderPromote()).toContain("Buying a placement opens soon");
  });

  it("needs a vendor profile and a session", async () => {
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await placeOrder({ category: "CATERING", months: 1 })).status).toBe(404);
    browser.cookie = "";
    expect((await placeOrder({ category: "CATERING", months: 1 })).status).toBe(401);
  });

  it("shows the order form with the price and each tab's vendors", async () => {
    await vendor();
    const html = await renderPromote();
    expect(html).toContain("Buy a placement");
    expect(html).toContain("₦25,000");
    expect(html).toContain("Cake");
    expect(html).toContain("Nobody in this tab now");
  });
});

describe("cancelling an order", () => {
  it("lets the vendor cancel their own before paying, and nobody else's", async () => {
    await vendor("other-vendor");
    const theirs = (await (await placeOrder({ category: "CATERING", months: 1 })).json()) as {
      order: { id: string };
    };

    await vendor();
    expect((await cancelOrder(theirs.order.id)).status).toBe(404);
    const mine = (await (await placeOrder({ category: "CATERING", months: 1 })).json()) as {
      order: { id: string };
    };
    expect((await cancelOrder(mine.order.id)).status).toBe(200);
    expect((await cancelOrder(mine.order.id)).status).toBe(409);
    expect(
      (await prisma.placementOrder.findUniqueOrThrow({ where: { id: theirs.order.id } })).status,
    ).toBe("AWAITING_PAYMENT");
  });
});

async function orderFor(slug: string, body: unknown) {
  await vendor(slug);
  const response = await placeOrder(body);
  expect(response.status).toBe(201);
  return ((await response.json()) as { order: { id: string; reference: string } }).order;
}

describe("confirming a payment", () => {
  it("places the vendor for each month, stacking after what they have, audited and emailed", async () => {
    const created = await orderFor("mama-t", { category: "CATERING", months: 2 });
    const mama = await vendorRepo.getBySlug("mama-t");
    // A free month already granted for next month: the order takes this month and the one after
    await prisma.vendorPlacement.create({
      data: {
        vendorId: mama!.id,
        category: "CATERING",
        source: "MANUAL",
        ...monthRange(addMonths(thisMonth(), 1)),
      },
    });
    const admin = await operator("admin@example.com", "admin");
    outbox.length = 0;

    const before = Date.now();
    expect(await confirmPlacementOrder(created.id, {}, form({ paymentRef: "FBN-000123" }))).toEqual(
      { done: expect.stringContaining("Paid") },
    );

    const paid = await prisma.vendorPlacement.findMany({
      where: { source: "PAID" },
      orderBy: { startsAt: "asc" },
    });
    expect(paid).toHaveLength(2);
    expect(paid[0]!.startsAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(paid[0]!.endsAt).toEqual(monthRange(thisMonth()).endsAt);
    expect(paid[1]).toMatchObject(monthRange(addMonths(thisMonth(), 2)));
    for (const placement of paid) {
      expect(placement).toMatchObject({
        vendorId: mama!.id,
        category: "CATERING",
        paymentRef: "FBN-000123",
        amountPaid: PRICE,
        currency: "NGN",
        orderId: created.id,
        createdByUserId: admin.id,
      });
    }
    expect(
      await prisma.placementOrder.findUniqueOrThrow({ where: { id: created.id } }),
    ).toMatchObject({ status: "PAID", paymentRef: "FBN-000123", confirmedByUserId: admin.id });
    expect((await vendorRepo.listPlacedNow()).map(({ vendor: v }) => v.slug)).toEqual(["mama-t"]);
    expect(await prisma.operatorAction.findFirstOrThrow()).toMatchObject({
      operatorId: admin.id,
      targetType: "PLACEMENT",
      targetId: created.id,
      action: "placement.order.paid",
      metadata: expect.objectContaining({
        reference: created.reference,
        paymentRef: "FBN-000123",
        months: [thisMonth(), addMonths(thisMonth(), 2)],
      }),
    });
    expect(outbox).toEqual([
      expect.objectContaining({
        to: "mama-t@example.com",
        subject: expect.stringContaining("Payment received"),
      }),
    ]);

    // Once only
    expect(
      (await confirmPlacementOrder(created.id, {}, form({ paymentRef: "FBN-000123" }))).error,
    ).toMatch(/already paid or cancelled/);
    expect(await prisma.vendorPlacement.count({ where: { source: "PAID" } })).toBe(2);
  });

  it("starts on the 1st of next month when asked", async () => {
    const created = await orderFor("mama-t", {
      category: "CAKE_DESSERTS",
      months: 1,
      startNextMonth: true,
    });
    await operator("owner@example.com", "owner");
    await confirmPlacementOrder(created.id, {}, form({ paymentRef: "GTB-42" }));
    expect(await prisma.vendorPlacement.findFirstOrThrow()).toMatchObject({
      category: "CAKE_DESSERTS",
      ...monthRange(addMonths(thisMonth(), 1)),
    });
  });

  it("refuses a vendor who was suspended meanwhile, so the operator refunds", async () => {
    const created = await orderFor("mama-t", { category: "CATERING", months: 1 });
    await prisma.vendorProfile.update({
      where: { slug: "mama-t" },
      data: { status: "SUSPENDED" },
    });
    await operator("admin@example.com", "admin");
    expect(
      (await confirmPlacementOrder(created.id, {}, form({ paymentRef: "FBN-1" }))).error,
    ).toMatch(/Refund the transfer/);
    expect(await prisma.vendorPlacement.count()).toBe(0);
  });

  it("needs the bank reference", async () => {
    const created = await orderFor("mama-t", { category: "CATERING", months: 1 });
    await operator("admin@example.com", "admin");
    expect((await confirmPlacementOrder(created.id, {}, form({ paymentRef: " " }))).error).toMatch(
      /bank's reference/,
    );
  });

  it("lets an operator cancel an order, audited, and lists those waiting", async () => {
    const created = await orderFor("mama-t", { category: "CATERING", months: 3 });
    await operator("admin@example.com", "admin");
    const html = renderToStaticMarkup(await PlacementsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Orders awaiting payment");
    expect(html).toContain(created.reference);
    expect(html).toContain("₦75,000");

    expect(await cancelPlacementOrder(created.id, {}, form({ note: "Never paid" }))).toEqual({
      done: "Cancelled.",
    });
    expect(await prisma.operatorAction.findFirstOrThrow()).toMatchObject({
      action: "placement.order.cancel",
      note: "Never paid",
    });
  });

  it("is refused to support, who still sees the orders", async () => {
    const created = await orderFor("mama-t", { category: "CATERING", months: 1 });
    await operator("support@example.com", "support");
    const html = renderToStaticMarkup(await PlacementsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain(created.reference);
    expect(html).not.toContain("Mark paid");
    await expect(
      confirmPlacementOrder(created.id, {}, form({ paymentRef: "FBN-1" })),
    ).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });
});

describe("suspending a vendor", () => {
  it("ends their running placements and removes upcoming ones, listed in the audit row", async () => {
    const created = await orderFor("mama-t", { category: "CATERING", months: 2 });
    await operator("admin@example.com", "admin");
    await confirmPlacementOrder(created.id, {}, form({ paymentRef: "FBN-9" }));
    const mama = (await vendorRepo.getBySlug("mama-t"))!;

    await suspendVendor(mama.id, {}, form({ reason: "Fake reviews and a copied portfolio." }));

    const left = await prisma.vendorPlacement.findMany();
    expect(left).toHaveLength(1);
    expect(left[0]!.endsAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(await vendorRepo.listPlacedNow()).toEqual([]);
    const audit = await prisma.operatorAction.findFirstOrThrow({
      where: { action: "vendor.suspend" },
    });
    expect(audit.metadata).toMatchObject({
      placementsEnded: [
        expect.objectContaining({ outcome: "ended", source: "PAID", paymentRef: "FBN-9" }),
        expect.objectContaining({ outcome: "cancelled", source: "PAID", amountPaid: PRICE }),
      ],
    });
  });
});
