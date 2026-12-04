import type { Metadata } from "next";
import Link from "next/link";
import type { VendorStatus } from "@prisma/client";
import { OPERATOR_ROLES, OPERATOR_ROLE_SUMMARIES } from "@/lib/operator-roles";
import { requireOperator } from "@/server/auth/require-operator";
import {
  platformMetricsRepo,
  type PlatformMetricKey,
} from "@/server/repositories/platform-metrics.repo";
import { MetricTile } from "@/components/operator/metric-tile";
import { VENDOR_STATUS_LABELS } from "@/components/vendor/vendor-steps";
import { formatMoney, PLACEMENT_MONTHLY_PRICE } from "@/lib/placement-pricing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Operator console" };

// What each number counts (T-706)
const METRIC_COPY: Record<PlatformMetricKey, { label: string; detail: string }> = {
  signups: { label: "Sign-ups", detail: "New accounts" },
  events: { label: "Events created", detail: "By any account" },
  invitations: { label: "Invitations", detail: "Guests added to an event" },
  replies: { label: "Replies", detail: "Guests marked coming or not" },
  checkIns: { label: "Check-ins", detail: "People let in at the door" },
  inquiries: { label: "Inquiries", detail: "Messages sent to vendors" },
};

// The order a vendor moves through, then the two that need attention
const VENDOR_STATUSES: VendorStatus[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "VERIFIED",
  "PUBLISHED",
  "REJECTED",
  "SUSPENDED",
];

const numberFormat = new Intl.NumberFormat("en-GB");

/**
 * The console's home: platform numbers for the last 30 days against the 30 before, vendors and
 * placements as they stand (T-706), the operator's role and what each role may do (T-702)
 */
export default async function OperatorOverviewPage() {
  const { role } = await requireOperator();
  const [metrics, revenue, vendors, placements] = await Promise.all([
    platformMetricsRepo.overview(),
    platformMetricsRepo.placementRevenue(),
    platformMetricsRepo.vendorsByStatus(),
    platformMetricsRepo.activePlacements(),
  ]);
  // A tile per currency paid in; before any payment, one at zero per currency on sale
  const revenueTiles = revenue.length
    ? revenue
    : Object.keys(PLACEMENT_MONTHLY_PRICE).map((currency) => ({
        currency,
        current: 0,
        previous: 0,
      }));

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">Overview</h1>
      <p className="mt-1.5 text-slate">
        Your role is <strong className="text-ink">{OPERATOR_ROLE_SUMMARIES[role].label}</strong>.
      </p>

      <h2 className="mt-8 mb-2 font-mono text-[13px] font-medium text-slate">LAST 30 DAYS</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map((metric) => (
          <MetricTile
            key={metric.key}
            {...METRIC_COPY[metric.key]}
            current={metric.current}
            previous={metric.previous}
          />
        ))}
        {revenueTiles.map((each) => (
          <MetricTile
            key={each.currency}
            label={
              revenueTiles.length > 1 ? `Placement revenue, ${each.currency}` : "Placement revenue"
            }
            detail="Placement payments confirmed"
            current={each.current}
            previous={each.previous}
            format={(value) => formatMoney(value, each.currency)}
          />
        ))}
      </ul>

      <h2 className="mt-8 mb-2 font-mono text-[13px] font-medium text-slate">VENDORS NOW</h2>
      <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
        <section
          aria-labelledby="vendors-by-status"
          className="rounded-2xl border-[1.5px] border-line bg-card p-5"
        >
          <h3 id="vendors-by-status" className="text-[15px] font-semibold">
            Vendor profiles by status
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {VENDOR_STATUSES.map((status) => (
              <li key={status}>
                <Link
                  href={`/dashboard/operator/vendors?status=${status}`}
                  className="flex min-h-11 flex-col justify-center rounded-xl px-3 py-2 hover:bg-sand"
                >
                  <span className="font-display text-2xl leading-none font-extrabold tracking-tight">
                    {numberFormat.format(vendors[status])}
                  </span>
                  <span className="mt-1 text-sm text-slate">{VENDOR_STATUS_LABELS[status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section
          aria-labelledby="active-placements"
          className="rounded-2xl border-[1.5px] border-line bg-card p-5"
        >
          <h3 id="active-placements" className="text-[15px] font-semibold">
            <Link href="/dashboard/operator/placements" className="hover:underline">
              Active placements
            </Link>
          </h3>
          <p className="text-sm text-slate">Running on the homepage now</p>
          <p className="mt-3 font-display text-4xl leading-none font-extrabold tracking-tight">
            {numberFormat.format(placements.paid + placements.manual)}
          </p>
          <dl className="mt-4 grid gap-1 font-mono text-xs text-slate">
            {[
              ["Paid", placements.paid],
              ["Free", placements.manual],
              ["Vendors", placements.vendors],
            ].map(([term, value]) => (
              <div key={term} className="flex justify-between">
                <dt>{term}</dt>
                <dd className="text-ink">{numberFormat.format(value as number)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <h2 className="mt-8 mb-2 font-mono text-[13px] font-medium text-slate">ROLES</h2>
      <ul className="grid gap-3 lg:grid-cols-3">
        {OPERATOR_ROLES.map((each) => (
          <li
            key={each}
            className={cn(
              "rounded-2xl border-[1.5px] bg-card p-5",
              each === role ? "border-ink" : "border-line",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-extrabold tracking-tight">
                {OPERATOR_ROLE_SUMMARIES[each].label}
              </h3>
              {each === role && (
                <span className="rounded-full bg-lime px-2.5 py-0.5 text-sm font-semibold text-ink">
                  You
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[15px] text-slate">{OPERATOR_ROLE_SUMMARIES[each].summary}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
