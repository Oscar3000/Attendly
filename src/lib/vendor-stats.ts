/**
 * Vendor numbers (T-815): profile views and impressions, counted per day by the server-rendered
 * pages that show a vendor, plus inquiries. Days are dates on Lagos time, like placement months
 */
import { addDays, localDate } from "./vendor-bookings";
import { PLACEMENT_TIME_ZONE } from "./placement-months";

export const STATS_TIME_ZONE = PLACEMENT_TIME_ZONE;
// How far back the dashboard's sparkline goes
export const SPARKLINE_DAYS = 90;

export type VendorStatMetric = "profileViews" | "homepageImpressions" | "directoryImpressions";

export interface VendorStatsDay {
  day: string; // "2026-12-06"
  profileViews: number;
  homepageImpressions: number;
  directoryImpressions: number;
  inquiries: number;
}

export type VendorStatsTotals = Omit<VendorStatsDay, "day">;

// The date `now` falls on, on the stats clock
export const statsDayOf = (now: Date): string => localDate(now, STATS_TIME_ZONE);

// Every date from `from` to `to`, both included
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export function totalsOf(days: VendorStatsDay[]): VendorStatsTotals {
  return days.reduce(
    (sum, day) => ({
      profileViews: sum.profileViews + day.profileViews,
      homepageImpressions: sum.homepageImpressions + day.homepageImpressions,
      directoryImpressions: sum.directoryImpressions + day.directoryImpressions,
      inquiries: sum.inquiries + day.inquiries,
    }),
    { profileViews: 0, homepageImpressions: 0, directoryImpressions: 0, inquiries: 0 },
  );
}

// Crawlers, link previews (WhatsApp, Slack, ...) and scripts. No user agent at all counts too
const BOT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|skype|headless|lighthouse|pagespeed|curl|wget|python|java\/|go-http|httpclient|axios|node-fetch|undici/i;

export const isLikelyBot = (userAgent: string | null | undefined): boolean =>
  !userAgent || BOT.test(userAgent);

// A router or browser prefetch, which isn't anyone looking at the page
export function isPrefetch(headers: Headers): boolean {
  if (headers.get("next-router-prefetch")) return true;
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`;
  return /prefetch/i.test(purpose);
}
