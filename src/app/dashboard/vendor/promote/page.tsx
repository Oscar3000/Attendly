import type { Metadata } from "next";
import Link from "next/link";
import type { PlacementOrder } from "@prisma/client";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { placementBankDetails } from "@/server/vendors/placement-orders";
import { PLACEABLE, placementOrderRepo } from "@/server/repositories/placement-order.repo";
import { placementRepo } from "@/server/repositories/placement.repo";
import { vendorStatsRepo } from "@/server/repositories/vendor-stats.repo";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { buttonClasses } from "@/components/ui/button";
import { categoryLabel, isPlaceableCategory } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { describeMonths, formatMoney, placementPrice } from "@/lib/placement-pricing";
import { PLACEMENT_TIME_ZONE } from "@/lib/placement-months";
import { formatEventDate, formatEventDateShort } from "@/lib/timezones";
import { LEGAL } from "@/lib/legal";
import { addDays } from "@/lib/vendor-bookings";
import { statsDayOf, totalsOf } from "@/lib/vendor-stats";
import { cn } from "@/lib/utils";
import { CancelOrderButton, OrderForm } from "./order-form";

export const metadata: Metadata = { title: "Promote · Attendly" };

const STATUS_LABEL: Record<PlacementOrder["status"], string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

/**
 * Promote (T-814a): buy homepage placement months in one of the vendor's categories, paid by
 * bank transfer quoting the order's reference until a payment provider lands (T-814b). Shows
 * the months the vendor already has, their inquiries, and their orders
 */
export default async function VendorPromotePage() {
  const { profile } = await requireVendorProfile();
  const now = new Date();
  const bank = placementBankDetails();
  const price = placementPrice(profile.currency);
  const placeable = PLACEABLE.includes(profile.status);
  const categories = [profile.category, ...profile.secondaryCategories].filter(isPlaceableCategory);

  const today = statsDayOf(now);
  const [covered, counts, orders, openOrder, last30] = await Promise.all([
    placementOrderRepo.coveredByCategory(profile.id, now),
    placementRepo.activeCounts(now),
    placementOrderRepo.listForVendor(profile.id),
    placementOrderRepo.openForVendor(profile.id, now),
    vendorStatsRepo.daily(profile.id, addDays(today, -29), today),
  ]);
  const numbers = totalsOf(last30);
  const vendorsNow = (category: string) =>
    counts.find((count) => count.category === category)?.vendors ?? 0;
  const day = (date: Date) => formatEventDate(date, PLACEMENT_TIME_ZONE);
  const yours = categories.filter((category) => (covered[category]?.length ?? 0) > 0);

  return (
    <main className="px-6 pt-12 pb-18">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-mono text-[13px] text-slate">
          VENDOR · {categoryLabel(profile.category).toUpperCase()} ·{" "}
          {regionName(profile.country, profile.region).toUpperCase()}
        </p>
        <h1 className="mt-2 font-display text-[clamp(2.75rem,6vw,4.5rem)] leading-none font-extrabold tracking-tight break-words">
          {profile.businessName}
        </h1>
        <div className="mt-6">
          <VendorNav />
        </div>

        <div className="mt-8 grid max-w-[1000px] items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid gap-6">
            <section aria-labelledby="promote-heading">
              <h2
                id="promote-heading"
                className="font-display text-3xl font-extrabold tracking-tight"
              >
                Get on the homepage
              </h2>
              <p className="mt-2 text-[17px]">
                The Attendly homepage has a tab for each category. Everyone with a placement that
                month shows in it, in a new order on every visit, marked Sponsored. There&apos;s no
                limit on places: everyone who pays is shown.
                {price !== undefined && (
                  <>
                    {" "}
                    A month costs{" "}
                    <span className="font-semibold">{formatMoney(price, profile.currency)}</span>.
                  </>
                )}
              </p>
            </section>

            {!placeable ? (
              <div className="rounded-[22px] bg-card p-6">
                <p className="font-semibold">
                  {profile.status === "SUSPENDED"
                    ? "Your listing is suspended, so you can't buy a placement."
                    : "Placements are for verified vendors."}
                </p>
                {profile.status !== "SUSPENDED" && (
                  <>
                    <p className="mt-1 text-slate">
                      Get your business verified first. You can buy a placement before you publish;
                      it shows once your page is live.
                    </p>
                    <Link
                      href="/dashboard/vendor/verification"
                      className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "mt-4")}
                    >
                      Verify your business
                    </Link>
                  </>
                )}
              </div>
            ) : !bank || price === undefined ? (
              <div className="rounded-[22px] bg-card p-6">
                <p className="font-semibold">Buying a placement opens soon.</p>
                <p className="mt-1 text-slate">
                  Want to be among the first? Email{" "}
                  <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
                    {LEGAL.contactEmail}
                  </a>
                  .
                </p>
              </div>
            ) : categories.length === 0 ? (
              <div className="rounded-[22px] bg-card p-6">
                <p className="font-semibold">There&apos;s no homepage tab for Other.</p>
                <p className="mt-1 text-slate">
                  Choose a main or extra category in{" "}
                  <Link href="/dashboard/vendor/profile" className="underline">
                    your profile
                  </Link>{" "}
                  to buy a placement in it.
                </p>
              </div>
            ) : openOrder ? (
              <section
                aria-labelledby="pay-heading"
                className="rounded-[22px] border-[1.5px] border-ink bg-card p-6"
              >
                <h2
                  id="pay-heading"
                  className="font-display text-2xl font-extrabold tracking-tight"
                >
                  Pay by bank transfer
                </h2>
                <p className="mt-1.5 text-[17px]">
                  {openOrder.months === 1 ? "1 month" : `${openOrder.months} months`} in{" "}
                  {categoryLabel(openOrder.category)}. Transfer the amount below with the reference,
                  by {day(openOrder.expiresAt)}.
                </p>
                <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {[
                    ["Amount", formatMoney(openOrder.amount, openOrder.currency)],
                    ["Reference (narration)", openOrder.reference],
                    ["Bank", bank.bankName],
                    ["Account name", bank.accountName],
                    ["Account number", bank.accountNumber],
                  ].map(([term, value]) => (
                    <div key={term}>
                      <dt className="text-sm text-slate">{term}</dt>
                      <dd className="font-mono text-lg font-medium break-all select-all">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-[15px] text-slate">
                  Without the reference we can&apos;t match your transfer. We&apos;ll email you when
                  it&apos;s matched, usually within one working day, and your placement starts then.
                  We&apos;ve emailed you these details too.
                </p>
                <div className="mt-4">
                  <CancelOrderButton id={openOrder.id} />
                </div>
              </section>
            ) : (
              <OrderForm
                categories={categories.map((category) => ({
                  value: category,
                  label: categoryLabel(category),
                  vendorsNow: vendorsNow(category),
                  covered: covered[category] ?? [],
                }))}
                monthlyPrice={price}
                currency={profile.currency}
                now={now.toISOString()}
              />
            )}

            {orders.length > 0 && (
              <section aria-labelledby="orders-heading">
                <h2 id="orders-heading" className="font-semibold">
                  Your orders
                </h2>
                <ul className="mt-2 grid gap-2">
                  {orders.map((order) => {
                    const expired = order.status === "AWAITING_PAYMENT" && order.expiresAt <= now;
                    return (
                      <li
                        key={order.id}
                        className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl bg-card px-4 py-3 text-[15px]"
                      >
                        <span className="font-mono text-sm">{order.reference}</span>
                        <span className="font-semibold">
                          {categoryLabel(order.category)} ·{" "}
                          {order.months === 1 ? "1 month" : `${order.months} months`}
                        </span>
                        <span>{formatMoney(order.amount, order.currency)}</span>
                        <span className="text-slate">
                          {formatEventDateShort(order.createdAt, PLACEMENT_TIME_ZONE)}
                        </span>
                        <span className="ml-auto text-sm font-semibold">
                          {expired ? "Expired" : STATUS_LABEL[order.status]}
                        </span>
                        {expired && (
                          <span className="w-full text-sm text-slate">
                            Paid already? Email{" "}
                            <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
                              {LEGAL.contactEmail}
                            </a>{" "}
                            with the reference and we&apos;ll match it.
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          <aside className="grid gap-4">
            <section aria-labelledby="numbers-heading" className="rounded-[22px] bg-card p-6">
              <h2 id="numbers-heading" className="font-semibold">
                Your last 30 days
              </h2>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3">
                {[
                  ["Profile views", numbers.profileViews],
                  ["Homepage impressions", numbers.homepageImpressions],
                  ["Directory impressions", numbers.directoryImpressions],
                  ["Inquiries from hosts", numbers.inquiries],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-slate">{label}</dt>
                    <dd className="font-display text-3xl font-extrabold">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="yours-heading" className="rounded-[22px] bg-card p-6">
              <h2 id="yours-heading" className="font-semibold">
                Your placements
              </h2>
              {yours.length === 0 ? (
                <p className="mt-1 text-slate">None from this month on.</p>
              ) : (
                <ul className="mt-2 grid gap-2">
                  {yours.map((category) => (
                    <li key={category}>
                      <span className="font-semibold">{categoryLabel(category)}</span>
                      <span className="block text-[15px] text-slate">
                        {describeMonths(covered[category]!)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {profile.status !== "PUBLISHED" && yours.length > 0 && (
                <p className="mt-3 text-sm text-slate">They show once your page is published.</p>
              )}
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
