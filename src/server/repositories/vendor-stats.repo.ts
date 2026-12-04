/**
 * Vendor numbers (T-815): daily counters in vendor_stats_daily, plus inquiries read from
 * vendor_inquiries by the day they were sent, on the same clock
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import {
  STATS_TIME_ZONE,
  daysBetween,
  statsDayOf,
  type VendorStatMetric,
  type VendorStatsDay,
} from "@/lib/vendor-stats";

// The column each metric adds to; identifiers come from here, never from input
const COLUMNS: Record<VendorStatMetric, string> = {
  profileViews: "profileViews",
  homepageImpressions: "homepageImpressions",
  directoryImpressions: "directoryImpressions",
};

export const vendorStatsRepo = {
  /**
   * Adds one to `metric` for each vendor today, in one statement. A vendor deleted since the
   * page was rendered is skipped rather than failing the rest
   */
  async record(metric: VendorStatMetric, vendorIds: string[], now = new Date()): Promise<void> {
    const ids = [...new Set(vendorIds)];
    if (ids.length === 0) return;
    const column = Prisma.raw(`"${COLUMNS[metric]}"`);
    await prisma.$executeRaw`
      INSERT INTO "vendor_stats_daily" ("vendorId", "day", ${column})
      SELECT "id", ${statsDayOf(now)}::date, 1
      FROM "vendor_profiles"
      WHERE "id" = ANY(${ids}::text[])
      ON CONFLICT ("vendorId", "day")
      DO UPDATE SET ${column} = "vendor_stats_daily".${column} + 1`;
  },

  // One entry per day from `from` to `to` (both included), days with nothing as zeros
  async daily(vendorId: string, from: string, to: string): Promise<VendorStatsDay[]> {
    const [stats, inquiries] = await Promise.all([
      prisma.vendorStatsDaily.findMany({
        where: { vendorId, day: { gte: new Date(from), lte: new Date(to) } },
      }),
      prisma.$queryRaw<{ day: string; count: bigint }[]>`
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${STATS_TIME_ZONE}, 'YYYY-MM-DD') AS day,
          COUNT(*) AS count
        FROM "vendor_inquiries"
        WHERE "vendorId" = ${vendorId}
          AND (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${STATS_TIME_ZONE})::date
            BETWEEN ${from}::date AND ${to}::date
        GROUP BY 1`,
    ]);
    const byDay = new Map(stats.map((row) => [row.day.toISOString().slice(0, 10), row]));
    const inquiriesByDay = new Map(inquiries.map(({ day, count }) => [day, Number(count)]));
    return daysBetween(from, to).map((day) => ({
      day,
      profileViews: byDay.get(day)?.profileViews ?? 0,
      homepageImpressions: byDay.get(day)?.homepageImpressions ?? 0,
      directoryImpressions: byDay.get(day)?.directoryImpressions ?? 0,
      inquiries: inquiriesByDay.get(day) ?? 0,
    }));
  },
};
