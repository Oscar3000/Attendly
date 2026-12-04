/**
 * Counting vendor numbers from the pages that show vendors (T-815). Called while a page
 * renders; the write runs after the response is sent, so it never slows a page down or breaks
 * it. Bots, link previews and prefetches aren't counted. No cookie or third-party script
 */
import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";
import { vendorStatsRepo } from "@/server/repositories/vendor-stats.repo";
import { isLikelyBot, isPrefetch, type VendorStatMetric } from "@/lib/vendor-stats";

export async function countVendorStat(
  metric: VendorStatMetric,
  vendorIds: string[],
): Promise<void> {
  if (vendorIds.length === 0) return;
  const requestHeaders = await headers();
  if (isLikelyBot(requestHeaders.get("user-agent")) || isPrefetch(requestHeaders)) return;
  const now = new Date();
  after(async () => {
    try {
      await vendorStatsRepo.record(metric, vendorIds, now);
    } catch (error) {
      console.error(`Failed to count vendor ${metric}`, error);
    }
  });
}
