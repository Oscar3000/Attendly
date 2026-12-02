import type { Metadata } from "next";
import { OPERATOR_ROLES, OPERATOR_ROLE_SUMMARIES } from "@/lib/operator-roles";
import { requireOperator } from "@/server/auth/require-operator";
import {
  platformMetricsRepo,
  type PlatformMetricKey,
} from "@/server/repositories/platform-metrics.repo";
import { MetricTile } from "@/components/operator/metric-tile";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Operator console" };

// What each number counts (T-706); vendor numbers join in Phase 8
const METRIC_COPY: Record<PlatformMetricKey, { label: string; detail: string }> = {
  signups: { label: "Sign-ups", detail: "New accounts" },
  events: { label: "Events created", detail: "By any account" },
  invitations: { label: "Invitations", detail: "Guests added to an event" },
  replies: { label: "Replies", detail: "Guests marked coming or not" },
  checkIns: { label: "Check-ins", detail: "People let in at the door" },
};

/**
 * The console's home: platform numbers for the last 30 days against the 30 before (T-706), the
 * operator's role and what each role may do (T-702)
 */
export default async function OperatorOverviewPage() {
  const { role } = await requireOperator();
  const metrics = await platformMetricsRepo.overview();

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
      </ul>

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
