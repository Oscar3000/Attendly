"use client";

import { useState } from "react";
import Link from "next/link";
import type { VendorCategory } from "@/lib/vendor-categories";
import { categoryLabel } from "@/lib/vendor-categories";
import { buttonClasses } from "@/components/ui/button";
import { VendorCardView, type VendorCardData } from "@/components/vendors/vendor-card";
import { cn } from "@/lib/utils";

export type LandingVendor = VendorCardData & { id: string };

export interface LandingVendorsData {
  // Every placed vendor now, per category, already shuffled for this request
  placed: { category: VendorCategory; vendor: LandingVendor }[];
  // The newest listed vendors, shown when nobody has a placement
  newest: LandingVendor[];
}

// Closes the grid: vendors find their way in from the homepage too
function ListYourBusiness() {
  return (
    <li className="grid">
      <Link
        href="/dashboard/vendor/new"
        className="flex min-h-[240px] flex-col justify-end rounded-[24px] bg-lime p-6 text-ink transition-transform hover:-translate-y-1"
      >
        <span className="font-mono text-[13px]">Are you a vendor?</span>
        <span className="mt-1.5 font-display text-[28px] leading-[1.05] font-extrabold tracking-tight">
          List your business and get found here.
        </span>
        <span className="mt-3.5 font-semibold underline underline-offset-4">
          List your business
        </span>
      </Link>
    </li>
  );
}

/**
 * "Vendors for your day" on the landing page (T-809). With placements, a tab per placed
 * category plus All, each listing every placed vendor (no cap: whoever paid is shown), in the
 * order the server shuffled for this visit. Without, the newest vendors; without any, the
 * list-your-business card alone
 */
export function LandingVendors({ placed, newest }: LandingVendorsData) {
  const categories = [...new Set(placed.map(({ category }) => category))].sort((a, b) =>
    categoryLabel(a).localeCompare(categoryLabel(b)),
  );
  const [tab, setTab] = useState<VendorCategory | "ALL">("ALL");
  const sponsored = placed.length > 0;

  // All: each placed vendor once, however many categories they're placed in
  const all = [...new Map(placed.map(({ vendor }) => [vendor.id, vendor])).values()];
  const shown = !sponsored
    ? newest
    : tab === "ALL"
      ? all
      : placed.filter(({ category }) => category === tab).map(({ vendor }) => vendor);

  return (
    <section id="vendors" aria-labelledby="vendors-heading" className="px-6 pb-24">
      <div className="mx-auto max-w-[1200px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[720px]">
            <p className="mb-2.5 font-mono text-[13px] text-slate">
              Verified vendors{sponsored ? " · sponsored this month" : ""}
            </p>
            <h2
              id="vendors-heading"
              className="font-display text-[clamp(2.25rem,4.5vw,3.75rem)] leading-[1.02] font-extrabold tracking-tight text-balance"
            >
              Vendors for your day.
            </h2>
            <p className="mt-3.5 text-lg text-slate">
              Photographers, caterers, DJs and more, each one checked by Attendly before
              they&apos;re listed.
            </p>
          </div>
          <Link href="/vendors" className={buttonClasses({ variant: "outline" })}>
            See all vendors
          </Link>
        </div>

        {sponsored && (
          <div role="group" aria-label="Vendor category" className="mt-7 flex flex-wrap gap-2">
            {(["ALL", ...categories] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
                className={cn(
                  "min-h-11 rounded-full border-[1.5px] px-4 text-[15px] font-semibold",
                  tab === value ? "border-ink bg-ink text-paper" : "border-line bg-card",
                )}
              >
                {value === "ALL" ? "All" : categoryLabel(value)}
              </button>
            ))}
          </div>
        )}

        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((vendor) => (
            <li key={vendor.id} className="grid">
              <VendorCardView vendor={vendor} headingLevel={3} />
            </li>
          ))}
          {!sponsored && <ListYourBusiness />}
        </ul>

        <p className="mt-5 text-sm text-slate">
          {sponsored
            ? "Vendors pay for a month in their category to appear here. Everyone who pays is shown, in a different order on every visit. "
            : "Every vendor is verified by Attendly before they're listed. "}
          <Link href="/dashboard/vendor/new" className="underline">
            List your business
          </Link>
        </p>
      </div>
    </section>
  );
}
