/**
 * Placement orders (T-814a): a vendor orders months in a category and pays by bank transfer
 * quoting the order's reference; an operator confirms the payment, which creates one PAID
 * placement per month bought. Every write takes the vendor's profile lock (lockVendorProfile),
 * like grants (placement.repo.ts), so an order, a grant and a suspension can't interleave
 *
 * fulfilPlacementOrder() is the one place an order becomes placements: the operator's "Mark
 * paid" calls it now, and the payment provider's webhook (T-814b) will call it too
 */
import "server-only";
import { randomInt } from "node:crypto";
import {
  Prisma,
  type PlacementOrder,
  type PlacementOrderStatus,
  type VendorCategory,
  type VendorStatus,
} from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import {
  ORDER_EXPIRY_DAYS,
  monthsTouched,
  orderMonths,
  placementRange,
} from "@/lib/placement-pricing";
import { monthKeyOf, monthRange } from "@/lib/placement-months";
import { lockVendorProfile } from "./vendor.repo";

export type { PlacementOrder, PlacementOrderStatus };

// Who can buy (and be given) placement months: verified vendors, listed or about to be
export const PLACEABLE: readonly VendorStatus[] = ["VERIFIED", "PUBLISHED"];

const DAY = 86_400_000;
// No 0/O, 1/I/L: the reference is typed into a banking app
const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function newOrderReference(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `ATT-${code}`;
}

export interface PendingOrderRow extends PlacementOrder {
  vendor: { id: string; slug: string; businessName: string; status: VendorStatus };
}

export type CreateOrderResult =
  | { ok: true; order: PlacementOrder }
  | { ok: false; reason: "missing" | "not-verified" | "category" | "open-order" };

export type CancelOrderResult =
  | { ok: true; order: PlacementOrder }
  | { ok: false; reason: "missing" | "status" };

export type ConfirmOrderResult =
  | { ok: true; order: PlacementOrder; months: string[] }
  | { ok: false; reason: "missing" | "status" | "not-verified" | "category" };

// The month keys the vendor already has in the category, from `from` on
async function coveredMonths(
  db: Prisma.TransactionClient,
  vendorId: string,
  category: VendorCategory,
  from: Date,
): Promise<string[]> {
  const placements = await db.vendorPlacement.findMany({
    where: { vendorId, category, endsAt: { gt: from } },
    select: { startsAt: true, endsAt: true },
  });
  return placements.flatMap(({ startsAt, endsAt }) => monthsTouched(startsAt, endsAt));
}

/**
 * Turn a paid order into placements, inside the caller's transaction, with the vendor's profile
 * already locked: one PAID placement per month the order covers (orderMonths), the current
 * month from `now`. Marks the order PAID. Doesn't check the vendor's status: the caller does
 */
export async function fulfilPlacementOrder(
  tx: Prisma.TransactionClient,
  order: PlacementOrder,
  payment: { paymentRef: string; confirmedByUserId: string | null },
  now: Date,
): Promise<{ order: PlacementOrder; months: string[] }> {
  const covered = await coveredMonths(
    tx,
    order.vendorId,
    order.category,
    monthRange(monthKeyOf(now)).startsAt,
  );
  const months = orderMonths(now, order.months, order.startNextMonth, covered);
  await tx.vendorPlacement.createMany({
    data: months.map((key) => ({
      vendorId: order.vendorId,
      category: order.category,
      ...placementRange(key, now),
      source: "PAID" as const,
      paymentRef: payment.paymentRef,
      amountPaid: order.monthlyPrice,
      currency: order.currency,
      createdByUserId: payment.confirmedByUserId,
      orderId: order.id,
    })),
  });
  const paid = await tx.placementOrder.update({
    where: { id: order.id },
    data: {
      status: "PAID",
      paidAt: now,
      paymentRef: payment.paymentRef,
      confirmedByUserId: payment.confirmedByUserId,
    },
  });
  return { order: paid, months };
}

export const placementOrderRepo = {
  /**
   * A new order awaiting payment, unless the vendor isn't verified, the category isn't one of
   * theirs, or they already have an order whose instructions are still up (one at a time, so a
   * transfer always matches one order)
   */
  async create(
    vendorId: string,
    input: {
      category: VendorCategory;
      months: number;
      startNextMonth: boolean;
      monthlyPrice: number;
      currency: string;
    },
    now = new Date(),
  ): Promise<CreateOrderResult> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await prisma.$transaction(async (tx): Promise<CreateOrderResult> => {
          const status = await lockVendorProfile(tx, vendorId);
          if (!status) return { ok: false, reason: "missing" };
          if (!PLACEABLE.includes(status)) return { ok: false, reason: "not-verified" };
          const profile = await tx.vendorProfile.findUniqueOrThrow({
            where: { id: vendorId },
            select: { category: true, secondaryCategories: true },
          });
          if (
            input.category === "OTHER" ||
            (profile.category !== input.category &&
              !profile.secondaryCategories.includes(input.category))
          ) {
            return { ok: false, reason: "category" };
          }
          const open = await tx.placementOrder.count({
            where: { vendorId, status: "AWAITING_PAYMENT", expiresAt: { gt: now } },
          });
          if (open > 0) return { ok: false, reason: "open-order" };

          const order = await tx.placementOrder.create({
            data: {
              vendorId,
              reference: newOrderReference(),
              category: input.category,
              months: input.months,
              startNextMonth: input.startNextMonth,
              monthlyPrice: input.monthlyPrice,
              amount: input.months * input.monthlyPrice,
              currency: input.currency,
              expiresAt: new Date(now.getTime() + ORDER_EXPIRY_DAYS * DAY),
            },
          });
          return { ok: true, order };
        });
      } catch (error) {
        // A reference that's taken already: draw another
        const taken =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
        if (!taken || attempt >= 4) throw error;
      }
    }
  },

  // The vendor's orders, newest first
  async listForVendor(vendorId: string, take = 10): Promise<PlacementOrder[]> {
    return prisma.placementOrder.findMany({
      where: { vendorId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take,
    });
  },

  // The vendor's order whose transfer instructions are showing, if any
  async openForVendor(vendorId: string, now = new Date()): Promise<PlacementOrder | null> {
    return prisma.placementOrder.findFirst({
      where: { vendorId, status: "AWAITING_PAYMENT", expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
    });
  },

  // The vendor's own month keys per category, from this month on (for the promote page)
  async coveredByCategory(
    vendorId: string,
    now = new Date(),
  ): Promise<Partial<Record<VendorCategory, string[]>>> {
    // From the start of this month, like fulfilPlacementOrder(): a month already had counts
    const placements = await prisma.vendorPlacement.findMany({
      where: { vendorId, endsAt: { gt: monthRange(monthKeyOf(now)).startsAt } },
      select: { category: true, startsAt: true, endsAt: true },
    });
    const covered: Partial<Record<VendorCategory, string[]>> = {};
    for (const { category, startsAt, endsAt } of placements) {
      (covered[category] ??= []).push(...monthsTouched(startsAt, endsAt));
    }
    for (const [category, months] of Object.entries(covered)) {
      covered[category as VendorCategory] = [...new Set(months)].sort();
    }
    return covered;
  },

  // The vendor cancels their own order before paying; another vendor's is "missing"
  async cancelOwn(vendorId: string, orderId: string, now = new Date()): Promise<CancelOrderResult> {
    return prisma.$transaction(async (tx): Promise<CancelOrderResult> => {
      await lockVendorProfile(tx, vendorId);
      const order = await tx.placementOrder.findFirst({ where: { id: orderId, vendorId } });
      if (!order) return { ok: false, reason: "missing" };
      if (order.status !== "AWAITING_PAYMENT") return { ok: false, reason: "status" };
      const cancelled = await tx.placementOrder.update({
        where: { id: order.id },
        data: { status: "CANCELLED", cancelledAt: now },
      });
      return { ok: true, order: cancelled };
    });
  },

  // Every order awaiting payment, oldest first, expired ones included (a late transfer happens)
  async listAwaiting(): Promise<PendingOrderRow[]> {
    return prisma.placementOrder.findMany({
      where: { status: "AWAITING_PAYMENT" },
      include: { vendor: { select: { id: true, slug: true, businessName: true, status: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  },

  /**
   * An operator confirms the transfer arrived: the placements are created and the order is
   * PAID, audited. Refused when the vendor can no longer be placed (suspended, verification
   * revoked) or the category stopped being theirs: the operator refunds instead
   */
  async confirm(
    operator: AuditActor,
    orderId: string,
    paymentRef: string,
    now = new Date(),
  ): Promise<ConfirmOrderResult> {
    const found = await prisma.placementOrder.findUnique({
      where: { id: orderId },
      select: { vendorId: true },
    });
    if (!found) return { ok: false, reason: "missing" };

    return prisma.$transaction(async (tx): Promise<ConfirmOrderResult> => {
      const status = await lockVendorProfile(tx, found.vendorId);
      const order = await tx.placementOrder.findUnique({ where: { id: orderId } });
      if (!order || !status) return { ok: false, reason: "missing" };
      if (order.status !== "AWAITING_PAYMENT") return { ok: false, reason: "status" };
      if (!PLACEABLE.includes(status)) return { ok: false, reason: "not-verified" };
      const profile = await tx.vendorProfile.findUniqueOrThrow({
        where: { id: order.vendorId },
        select: { slug: true, category: true, secondaryCategories: true },
      });
      if (
        profile.category !== order.category &&
        !profile.secondaryCategories.includes(order.category)
      ) {
        return { ok: false, reason: "category" };
      }

      const result = await fulfilPlacementOrder(
        tx,
        order,
        { paymentRef, confirmedByUserId: operator.user.id },
        now,
      );
      await recordOperatorAction(tx, operator, {
        targetType: "PLACEMENT",
        targetId: order.id,
        action: "placement.order.paid",
        metadata: {
          reference: order.reference,
          paymentRef,
          vendorId: order.vendorId,
          slug: profile.slug,
          category: order.category,
          months: result.months,
          amount: order.amount,
          currency: order.currency,
          ...(order.expiresAt <= now ? { late: true } : {}),
        },
      });
      return { ok: true, ...result };
    });
  },

  // An operator cancels an order nobody paid (or that was refunded outside Attendly), audited
  async cancel(
    operator: AuditActor,
    orderId: string,
    note: string | undefined,
    now = new Date(),
  ): Promise<CancelOrderResult> {
    const found = await prisma.placementOrder.findUnique({
      where: { id: orderId },
      select: { vendorId: true },
    });
    if (!found) return { ok: false, reason: "missing" };
    return prisma.$transaction(async (tx): Promise<CancelOrderResult> => {
      await lockVendorProfile(tx, found.vendorId);
      const order = await tx.placementOrder.findUnique({ where: { id: orderId } });
      if (!order) return { ok: false, reason: "missing" };
      if (order.status !== "AWAITING_PAYMENT") return { ok: false, reason: "status" };
      const cancelled = await tx.placementOrder.update({
        where: { id: order.id },
        data: { status: "CANCELLED", cancelledAt: now },
      });
      await recordOperatorAction(tx, operator, {
        targetType: "PLACEMENT",
        targetId: order.id,
        action: "placement.order.cancel",
        note,
        metadata: {
          reference: order.reference,
          vendorId: order.vendorId,
          category: order.category,
          months: order.months,
          amount: order.amount,
          currency: order.currency,
        },
      });
      return { ok: true, order: cancelled };
    });
  },
};
