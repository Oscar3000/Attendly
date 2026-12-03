import type { Metadata } from "next";
import Link from "next/link";
import { requireOperator } from "@/server/auth/require-operator";
import { placementRepo, type PlacementRow } from "@/server/repositories/placement.repo";
import { EndPlacementForm, GrantPlacementForm } from "@/components/operator/placement-forms";
import { buttonClasses } from "@/components/ui/button";
import { roleHasPermission } from "@/lib/operator-roles";
import {
  PLACEMENT_TIME_ZONE,
  addMonths,
  grantableMonths,
  isMonthKey,
  monthKeyOf,
  monthLabel,
  monthRange,
} from "@/lib/placement-months";
import { formatEventDateShort } from "@/lib/timezones";
import { VENDOR_CATEGORIES, categoryLabel, isPlaceableCategory } from "@/lib/vendor-categories";
import { cn } from "@/lib/utils";
import { endPlacement, grantPlacement } from "./actions";

export const metadata: Metadata = { title: "Placements · Operator console" };

const MINUTE = 60 * 1000;

// Where a placement is, as of now
function stateOf(placement: PlacementRow, now: Date) {
  if (placement.endsAt <= now) return "over";
  return placement.startsAt <= now ? "active" : "upcoming";
}

/**
 * Vendor placements (T-809): who is in which homepage tab, month by month, and a free month for
 * launch partners. Support reads; owners and admins grant, end early and cancel, all audited.
 * Paid placements (T-814) are the same rows, listed here too
 */
export default async function PlacementsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const operator = await requireOperator({ placement: ["read"] });
  const canGrant = roleHasPermission(operator.role, { placement: ["grant"] });
  const now = new Date();
  const requested = (await searchParams).month ?? "";
  const month = isMonthKey(requested) ? requested : monthKeyOf(now);
  const { startsAt, endsAt } = monthRange(month);
  const [placements, active] = await Promise.all([
    placementRepo.listOverlapping(startsAt, endsAt),
    placementRepo.activeCounts(now),
  ]);
  const day = (date: Date) => formatEventDateShort(date, PLACEMENT_TIME_ZONE);
  // The last day a placement covers (its end is midnight after it)
  const lastDay = (placement: PlacementRow) => day(new Date(placement.endsAt.getTime() - MINUTE));
  const monthHref = (key: string) => `/dashboard/operator/placements?month=${key}`;

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">
        Placements
      </h1>
      <p className="mt-2 max-w-[720px] text-slate">
        Every vendor with a placement shows in that category&apos;s tab on the homepage for its
        dates, in a new order on every visit. Months run on Lagos time.
      </p>

      <section aria-labelledby="active-heading" className="mt-6">
        <h2 id="active-heading" className="font-semibold">
          On the homepage now
        </h2>
        {active.length === 0 ? (
          <p className="mt-1 text-slate">Nobody: the homepage shows the newest vendors instead.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {active
              .sort((a, b) => b.vendors - a.vendors)
              .map(({ category, vendors }) => (
                <li key={category} className="rounded-full bg-card px-3.5 py-1.5 text-[15px]">
                  {categoryLabel(category)}{" "}
                  <span className="font-mono text-sm text-slate">{vendors}</span>
                </li>
              ))}
          </ul>
        )}
      </section>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="month-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="month-heading" className="font-display text-3xl font-extrabold tracking-tight">
              {monthLabel(month)}
            </h2>
            <nav aria-label="Months" className="flex items-center gap-2">
              <Link
                href={monthHref(addMonths(month, -1))}
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                <span aria-hidden>←</span> {monthLabel(addMonths(month, -1))}
              </Link>
              {month !== monthKeyOf(now) && (
                <Link
                  href={monthHref(monthKeyOf(now))}
                  className="inline-flex min-h-11 items-center px-2 font-semibold underline"
                >
                  This month
                </Link>
              )}
              <Link
                href={monthHref(addMonths(month, 1))}
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                {monthLabel(addMonths(month, 1))} <span aria-hidden>→</span>
              </Link>
            </nav>
          </div>

          {placements.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-card p-5 text-slate">
              No placements in {monthLabel(month)}.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl bg-card">
              <table className="w-full text-left text-[15px]">
                <thead className="font-mono text-xs text-slate">
                  <tr className="border-b-[1.5px] border-line">
                    <th scope="col" className="px-4 py-3 font-medium">
                      Category
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Vendor
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Source
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Dates
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {placements.map((placement) => {
                    const state = stateOf(placement, now);
                    return (
                      <tr key={placement.id} className="border-b-[1.5px] border-line last:border-0">
                        <td className="px-4 py-3 font-semibold">
                          {categoryLabel(placement.category)}
                        </td>
                        <td className="px-4 py-3">
                          <Link href={`/vendors/${placement.vendor.slug}`} className="underline">
                            {placement.vendor.businessName}
                          </Link>
                          {placement.vendor.status !== "PUBLISHED" && (
                            <span className="block text-sm text-slate">
                              Not published, so not shown
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 font-mono text-xs",
                              placement.source === "PAID"
                                ? "bg-ink text-paper"
                                : "bg-sand text-ink",
                            )}
                          >
                            {placement.source === "PAID" ? "paid" : "free"}
                          </span>
                          {placement.createdBy && (
                            <span className="block text-sm text-slate">
                              by {placement.createdBy.name}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate">
                          {day(placement.startsAt)} – {lastDay(placement)}
                          <span className="block text-sm">
                            {state === "active"
                              ? "Showing now"
                              : state === "upcoming"
                                ? "Starts later"
                                : "Over"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canGrant && state !== "over" && (
                            <EndPlacementForm
                              action={endPlacement.bind(null, placement.id)}
                              label={state === "active" ? "End now" : "Cancel"}
                              confirmation={
                                state === "active"
                                  ? `End ${placement.vendor.businessName}'s placement now? It leaves the homepage at once.`
                                  : `Cancel ${placement.vendor.businessName}'s placement before it starts?`
                              }
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2.5 text-sm text-slate">
            Ending a paid placement early also needs a refund in the payment provider, noted in the
            audit log.
          </p>
        </section>

        {canGrant && (
          <GrantPlacementForm
            action={grantPlacement}
            categories={VENDOR_CATEGORIES.filter(({ value }) => isPlaceableCategory(value)).map(
              ({ value, label }) => ({ value, label }),
            )}
            months={grantableMonths(now).map((key) => ({ value: key, label: monthLabel(key) }))}
          />
        )}
      </div>
    </>
  );
}
