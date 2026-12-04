import { formatEventDateShort } from "@/lib/timezones";
import { STATS_TIME_ZONE, totalsOf, type VendorStatsDay } from "@/lib/vendor-stats";

interface VendorStatsCardProps {
  // This month so far, on the stats clock
  month: VendorStatsDay[];
  // The last SPARKLINE_DAYS days, oldest first
  recent: VendorStatsDay[];
}

const numberFormat = new Intl.NumberFormat("en-GB");
const dayLabel = (day: string) => formatEventDateShort(new Date(`${day}T12:00:00Z`), "UTC");

/**
 * "This month" on the vendor dashboard (T-815): profile views, homepage and directory
 * impressions, and inquiries so far this month, with a sparkline of daily profile views over
 * the last 90 days. The sparkline is CSS bars, each with its day and value on hover; a sentence
 * gives screen readers the same picture
 */
export function VendorStatsCard({ month, recent }: VendorStatsCardProps) {
  const totals = totalsOf(month);
  const numbers = [
    { label: "Profile views", value: totals.profileViews },
    { label: "Homepage impressions", value: totals.homepageImpressions },
    { label: "Directory impressions", value: totals.directoryImpressions },
    { label: "Inquiries", value: totals.inquiries },
  ];
  const max = Math.max(1, ...recent.map((day) => day.profileViews));
  const recentViews = totalsOf(recent).profileViews;
  const busiest = recent.reduce<VendorStatsDay | undefined>(
    (best, day) => (day.profileViews > (best?.profileViews ?? 0) ? day : best),
    undefined,
  );

  return (
    <section aria-labelledby="stats-heading" className="rounded-[22px] bg-card p-6">
      <h2 id="stats-heading" className="font-display text-2xl font-extrabold tracking-tight">
        This month
      </h2>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {numbers.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-sm text-slate">{label}</dt>
            <dd className="font-display text-3xl leading-tight font-extrabold">
              {numberFormat.format(value)}
            </dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-6 text-[15px] font-semibold">Profile views, last {recent.length} days</h3>
      <p className="sr-only">
        {recentViews === 0
          ? "No views yet."
          : `${numberFormat.format(recentViews)} in all; the busiest day was ${dayLabel(busiest!.day)} with ${numberFormat.format(busiest!.profileViews)}.`}
      </p>
      <div aria-hidden="true" className="mt-2 flex h-16 items-end gap-px border-b border-line">
        {recent.map((day) => (
          <div
            key={day.day}
            title={`${dayLabel(day.day)}: ${numberFormat.format(day.profileViews)}`}
            className="flex h-full flex-1 items-end hover:bg-sand"
          >
            {day.profileViews > 0 && (
              <div
                className="w-full rounded-t-[2px] bg-ink"
                style={{ height: `${Math.max((day.profileViews / max) * 100, 4)}%` }}
              />
            )}
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between font-mono text-xs text-slate">
        <span>{recent[0] && dayLabel(recent[0].day)}</span>
        <span>Today</span>
      </div>
      <p className="mt-4 text-sm text-slate">
        Counted on Attendly&apos;s own pages ({STATS_TIME_ZONE.replace("Africa/", "")} time), not
        counting you, Attendly staff or search engines.
      </p>
    </section>
  );
}
