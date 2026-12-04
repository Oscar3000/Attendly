import type { Metadata } from "next";
import Link from "next/link";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { vendorStatsRepo } from "@/server/repositories/vendor-stats.repo";
import { VendorStatsCard } from "@/components/vendor/vendor-stats-card";
import { addDays } from "@/lib/vendor-bookings";
import { SPARKLINE_DAYS, statsDayOf } from "@/lib/vendor-stats";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { VENDOR_STEPS, vendorProgress } from "@/components/vendor/vendor-steps";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { LEGAL } from "@/lib/legal";
import { isProfileComplete } from "@/lib/vendor-profile";
import { cn } from "@/lib/utils";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = { title: "Vendor dashboard · Attendly" };

/**
 * The vendor's home (T-803): where their profile is on its way to going live, and the way to
 * each part of the vendor dashboard. Without a profile, /dashboard/vendor/new
 */
export default async function VendorDashboardPage() {
  const { profile } = await requireVendorProfile();
  const complete = isProfileComplete(profile, await vendorRepo.countImages(profile.id));
  const progress = vendorProgress(profile.status, complete);
  // Numbers once the page has been live (T-815): this month so far and the sparkline's days
  const today = statsDayOf(new Date());
  const recent =
    profile.publishedAt !== null
      ? await vendorStatsRepo.daily(profile.id, addDays(today, 1 - SPARKLINE_DAYS), today)
      : null;
  const month = recent?.filter(({ day }) => day.slice(0, 7) === today.slice(0, 7));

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

        <section
          aria-labelledby="status-heading"
          className={cn(
            "mt-8 max-w-[720px] rounded-[22px] bg-card p-6",
            progress.tone === "attention" && "border-[1.5px] border-ember",
          )}
        >
          <h2 id="status-heading" className="font-display text-2xl font-extrabold tracking-tight">
            {profile.status === "SUSPENDED" ? "Suspended" : "Getting listed"}
          </h2>
          <p className="mt-1.5 text-[17px]">
            {progress.message}
            {profile.status === "SUSPENDED" && (
              <>
                {" "}
                <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
                  {LEGAL.contactEmail}
                </a>
              </>
            )}
          </p>
          {profile.status === "SUSPENDED" && profile.suspensionReason && (
            <p className="mt-2 text-[17px]">
              The reason: <q className="font-semibold">{profile.suspensionReason}</q>
            </p>
          )}
          {profile.status === "REJECTED" && profile.rejectionReason && (
            <p className="mt-2 text-[17px]">
              Our reviewer wrote: <q className="font-semibold">{profile.rejectionReason}</q>
            </p>
          )}

          {profile.status !== "SUSPENDED" && (
            <ol className="mt-5 grid gap-2">
              {VENDOR_STEPS.map((step, index) => {
                const done = index < progress.current;
                const current = index === progress.current;
                return (
                  <li
                    key={step}
                    aria-current={current ? "step" : undefined}
                    className="flex min-h-11 items-center gap-3"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full font-mono text-[13px] font-medium",
                        done && "bg-lime text-ink",
                        current && "bg-ink text-paper",
                        !done && !current && "border-[1.5px] border-line text-slate",
                      )}
                    >
                      {done ? "✓" : index + 1}
                    </span>
                    <span
                      className={cn(current && "font-semibold", !done && !current && "text-slate")}
                    >
                      {step}
                      {done && <span className="sr-only"> (done)</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          <div className="mt-5 flex flex-wrap gap-x-6">
            {/* The profile editor also publishes, once verified */}
            {(progress.current === 0 || profile.status === "VERIFIED") && (
              <Link
                href="/dashboard/vendor/profile"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
              >
                {profile.status === "VERIFIED" ? "Publish your page" : "Complete your profile"}
              </Link>
            )}
            {progress.current === 1 && (
              <Link
                href="/dashboard/vendor/verification"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
              >
                {profile.status === "REJECTED" ? "Fix and resubmit" : "Verify your business"}
              </Link>
            )}
            {profile.status === "PUBLISHED" && (
              <Link
                href={`/vendors/${profile.slug}`}
                className="inline-flex min-h-11 items-center font-semibold underline"
              >
                View public page
              </Link>
            )}
          </div>
        </section>

        {recent && month && (
          <div className="mt-6 max-w-[720px]">
            <VendorStatsCard month={month} recent={recent} />
          </div>
        )}
      </div>
    </main>
  );
}
