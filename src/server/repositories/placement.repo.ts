/**
 * Vendor placements for the operator console (T-809). The homepage reads them through
 * vendorRepo.listPlacedNow(); this file is what operators see and change. Every write is
 * audited in its own transaction (recordOperatorAction), and locks the vendor's profile row so
 * two grants for the same vendor and month can't both pass the overlap check
 */
import "server-only";
import type { VendorCategory, VendorPlacementSource, VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import { lockVendorProfile } from "./vendor.repo";

export interface PlacementRow {
  id: string;
  category: VendorCategory;
  startsAt: Date;
  endsAt: Date;
  source: VendorPlacementSource;
  createdAt: Date;
  vendor: { id: string; slug: string; businessName: string; status: VendorStatus };
  createdBy: { name: string } | null;
}

export type GrantResult =
  | { ok: true; placement: PlacementRow }
  | {
      ok: false;
      reason: "no-vendor" | "not-verified" | "category" | "overlap";
    };

export type EndResult =
  | { ok: true; outcome: "ended" | "cancelled" }
  | { ok: false; reason: "missing" | "over" };

const rowSelect = {
  id: true,
  category: true,
  startsAt: true,
  endsAt: true,
  source: true,
  createdAt: true,
  vendor: { select: { id: true, slug: true, businessName: true, status: true } },
  createdBy: { select: { name: true } },
} as const;

// A vendor can be granted a month once verified: a placement for a profile that isn't live
// yet waits for it (the homepage only shows listed vendors)
const GRANTABLE: VendorStatus[] = ["VERIFIED", "PUBLISHED"];

export const placementRepo = {
  // Every placement that overlaps [from, to), by category, then vendor
  async listOverlapping(from: Date, to: Date): Promise<PlacementRow[]> {
    return prisma.vendorPlacement.findMany({
      where: { startsAt: { lt: to }, endsAt: { gt: from } },
      select: rowSelect,
      orderBy: [{ category: "asc" }, { startsAt: "asc" }, { createdAt: "asc" }],
    });
  },

  // Active placements per category right now (each vendor once per category)
  async activeCounts(now: Date): Promise<{ category: VendorCategory; vendors: number }[]> {
    const rows = await prisma.vendorPlacement.findMany({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      select: { category: true, vendorId: true },
      distinct: ["category", "vendorId"],
    });
    const counts = new Map<VendorCategory, number>();
    for (const { category } of rows) counts.set(category, (counts.get(category) ?? 0) + 1);
    return [...counts].map(([category, vendors]) => ({ category, vendors }));
  },

  /**
   * A MANUAL placement for the vendor with this slug, in one of their categories, for
   * [startsAt, endsAt), unless they already have one overlapping it in that category
   */
  async grant(
    operator: AuditActor,
    input: {
      slug: string;
      category: VendorCategory;
      startsAt: Date;
      endsAt: Date;
      month: string;
      note?: string | undefined;
    },
  ): Promise<GrantResult> {
    const vendor = await prisma.vendorProfile.findUnique({
      where: { slug: input.slug },
      select: { id: true, slug: true, category: true, secondaryCategories: true },
    });
    if (!vendor) return { ok: false, reason: "no-vendor" };

    return prisma.$transaction(async (tx): Promise<GrantResult> => {
      const status = await lockVendorProfile(tx, vendor.id);
      if (!status) return { ok: false, reason: "no-vendor" };
      if (!GRANTABLE.includes(status)) return { ok: false, reason: "not-verified" };
      if (
        vendor.category !== input.category &&
        !vendor.secondaryCategories.includes(input.category)
      ) {
        return { ok: false, reason: "category" };
      }
      const overlapping = await tx.vendorPlacement.count({
        where: {
          vendorId: vendor.id,
          category: input.category,
          startsAt: { lt: input.endsAt },
          endsAt: { gt: input.startsAt },
        },
      });
      if (overlapping > 0) return { ok: false, reason: "overlap" };

      const placement = await tx.vendorPlacement.create({
        data: {
          vendorId: vendor.id,
          category: input.category,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          source: "MANUAL",
          createdByUserId: operator.user.id,
        },
        select: rowSelect,
      });
      await recordOperatorAction(tx, operator, {
        targetType: "PLACEMENT",
        targetId: placement.id,
        action: "placement.create",
        note: input.note,
        metadata: {
          vendorId: vendor.id,
          slug: vendor.slug,
          category: input.category,
          month: input.month,
          startsAt: input.startsAt.toISOString(),
          endsAt: input.endsAt.toISOString(),
        },
      });
      return { ok: true, placement };
    });
  },

  /**
   * Stop a placement: one that has started ends now (its row stays, dated); one that hasn't
   * started is cancelled (deleted, its details kept in the audit row). One that's over is left
   */
  async end(
    operator: AuditActor,
    placementId: string,
    now: Date,
    note?: string,
  ): Promise<EndResult> {
    return prisma.$transaction(async (tx): Promise<EndResult> => {
      const placement = await tx.vendorPlacement.findUnique({
        where: { id: placementId },
        select: {
          id: true,
          vendorId: true,
          category: true,
          startsAt: true,
          endsAt: true,
          source: true,
        },
      });
      if (!placement) return { ok: false, reason: "missing" };
      await lockVendorProfile(tx, placement.vendorId);
      if (placement.endsAt <= now) return { ok: false, reason: "over" };

      const started = placement.startsAt <= now;
      if (started) {
        await tx.vendorPlacement.update({ where: { id: placement.id }, data: { endsAt: now } });
      } else {
        await tx.vendorPlacement.delete({ where: { id: placement.id } });
      }
      await recordOperatorAction(tx, operator, {
        targetType: "PLACEMENT",
        targetId: placement.id,
        action: started ? "placement.end" : "placement.cancel",
        note,
        metadata: {
          vendorId: placement.vendorId,
          category: placement.category,
          source: placement.source,
          startsAt: placement.startsAt.toISOString(),
          endsAt: placement.endsAt.toISOString(),
          ...(started ? { endedAt: now.toISOString() } : {}),
        },
      });
      return { ok: true, outcome: started ? "ended" : "cancelled" };
    });
  },
};
