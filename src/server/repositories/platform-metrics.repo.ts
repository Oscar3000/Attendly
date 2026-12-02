/**
 * Platform numbers for the operator console's Overview (T-706): each count for the last 30
 * days against the 30 before. Read straight from the tables, no third-party analytics
 *
 * Vendor profiles, inquiries and placements join this list in Phase 8, when their tables exist
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";

export const PERIOD_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type PlatformMetricKey = "signups" | "events" | "invitations" | "replies" | "checkIns";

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
};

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
    const middle = new Date(now.getTime() - PERIOD_DAYS * DAY);
    const start = new Date(now.getTime() - 2 * PERIOD_DAYS * DAY);
    const keys = Object.keys(SOURCES) as PlatformMetricKey[];
    const counts = await Promise.all(
      keys.map((key) => countPeriods(SOURCES[key], start, middle, now)),
    );
    return keys.map((key, index) => ({ key, ...counts[index]! }));
  },
};
