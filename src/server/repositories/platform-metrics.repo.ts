/**
 * Platform numbers for the operator console's Overview (T-706): each count for the last 30
 * days against the 30 before, plus a few that are a state right now (vendors by status, active
 * placements). Read straight from the tables, no third-party analytics
 */
import "server-only";
import { Prisma, type VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";

export const PERIOD_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type PlatformMetricKey =
  | "signups"
  | "events"
  | "invitations"
  | "replies"
  | "checkIns"
  | "inquiries";

export interface PlatformMetric {
  key: PlatformMetricKey;
  // The last 30 days, and the 30 days before that
  current: number;
  previous: number;
}

// Which table and timestamp each number counts. Check-ins sum their people, not their rows
const SOURCES: Record<PlatformMetricKey, { table: string; column: string; sum?: string }> = {
  signups: { table: "users", column: "createdAt" },
  events: { table: "events", column: "createdAt" },
  invitations: { table: "invitations", column: "createdAt" },
  replies: { table: "invitations", column: "respondedAt" },
  checkIns: { table: "check_ins", column: "createdAt", sum: "count" },
  inquiries: { table: "vendor_inquiries", column: "createdAt" },
};

// Confirmed placement payments in one currency (minor units), by when they were confirmed
export interface PlacementRevenue {
  currency: string;
  current: number;
  previous: number;
}

// Placements running right now, and how many vendors they cover
export interface ActivePlacements {
  paid: number;
  manual: number;
  vendors: number;
}

// The two 30-day periods ending at `now`: [start, middle) and [middle, now)
function periods(now: Date) {
  return {
    start: new Date(now.getTime() - 2 * PERIOD_DAYS * DAY),
    middle: new Date(now.getTime() - PERIOD_DAYS * DAY),
  };
}

async function countPeriods(
  { table, column, sum }: (typeof SOURCES)[PlatformMetricKey],
  start: Date,
  middle: Date,
  end: Date,
): Promise<{ current: number; previous: number }> {
  // Identifiers come from SOURCES above, never from input
  const id = (name: string) => Prisma.raw(`"${name}"`);
  const value = sum ? Prisma.sql`${id(sum)}` : Prisma.sql`1`;
  const [row] = await prisma.$queryRaw<{ current: bigint | null; previous: bigint | null }[]>`
    SELECT
      SUM(CASE WHEN ${id(column)} >= ${middle} THEN ${value} ELSE 0 END) AS current,
      SUM(CASE WHEN ${id(column)} < ${middle} THEN ${value} ELSE 0 END) AS previous
    FROM ${id(table)}
    WHERE ${id(column)} >= ${start} AND ${id(column)} < ${end}`;
  return { current: Number(row?.current ?? 0), previous: Number(row?.previous ?? 0) };
}

export const platformMetricsRepo = {
  async overview(now = new Date()): Promise<PlatformMetric[]> {
    const { start, middle } = periods(now);
    const keys = Object.keys(SOURCES) as PlatformMetricKey[];
    const counts = await Promise.all(
      keys.map((key) => countPeriods(SOURCES[key], start, middle, now)),
    );
    return keys.map((key, index) => ({ key, ...counts[index]! }));
  },

  /**
   * Paid placement orders confirmed in each period, per currency (an order's amount counts on
   * the day it was marked paid). Refunds are bank transfers noted in the audit log, not data,
   * so they aren't taken off
   */
  async placementRevenue(now = new Date()): Promise<PlacementRevenue[]> {
    const { start, middle } = periods(now);
    const rows = await prisma.$queryRaw<
      { currency: string; current: bigint | null; previous: bigint | null }[]
    >`
      SELECT
        "currency",
        SUM(CASE WHEN "paidAt" >= ${middle} THEN "amount" ELSE 0 END) AS current,
        SUM(CASE WHEN "paidAt" < ${middle} THEN "amount" ELSE 0 END) AS previous
      FROM "placement_orders"
      WHERE "status" = 'PAID' AND "paidAt" >= ${start} AND "paidAt" < ${now}
      GROUP BY "currency"
      ORDER BY "currency"`;
    return rows.map(({ currency, current, previous }) => ({
      currency,
      current: Number(current ?? 0),
      previous: Number(previous ?? 0),
    }));
  },

  // Every vendor profile by status right now; statuses with none are 0
  async vendorsByStatus(): Promise<Record<VendorStatus, number>> {
    const rows = await prisma.vendorProfile.groupBy({ by: ["status"], _count: { _all: true } });
    const counts: Record<VendorStatus, number> = {
      DRAFT: 0,
      PENDING_REVIEW: 0,
      VERIFIED: 0,
      PUBLISHED: 0,
      REJECTED: 0,
      SUSPENDED: 0,
    };
    for (const row of rows) counts[row.status] = row._count._all;
    return counts;
  },

  // Placements running at `now`, paid or granted, and the vendors they cover
  async activePlacements(now = new Date()): Promise<ActivePlacements> {
    const rows = await prisma.vendorPlacement.findMany({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      select: { source: true, vendorId: true },
    });
    return {
      paid: rows.filter((row) => row.source === "PAID").length,
      manual: rows.filter((row) => row.source === "MANUAL").length,
      vendors: new Set(rows.map((row) => row.vendorId)).size,
    };
  },
};
