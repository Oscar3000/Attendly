import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { countVendorStat } from "@/server/vendors/vendor-stats";
import { SiteHeader } from "@/components/vendors/site-header";
import { VendorCardView } from "@/components/vendors/vendor-card";
import { buttonClasses } from "@/components/ui/button";
import { selectClass } from "@/components/events/event-form";
import { VENDOR_CATEGORIES, categoryLabel, categorySlug } from "@/lib/vendor-categories";
import {
  DEFAULT_VENDOR_COUNTRY,
  countryName,
  regionName,
  vendorCountry,
} from "@/lib/vendor-countries";
import {
  DIRECTORY_EVENT_TYPES,
  Q_MAX,
  directoryHref,
  hasFilters,
  parseDirectoryQuery,
  type DirectoryQuery,
} from "@/lib/vendor-directory";
import { cn } from "@/lib/utils";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// "Catering vendors in Lagos": the page's title and heading for its filters
function describe(query: DirectoryQuery): string {
  const what = query.category ? `${categoryLabel(query.category)} vendors` : "Vendors";
  const where = query.region
    ? regionName(query.country ?? DEFAULT_VENDOR_COUNTRY, query.region)
    : query.country
      ? countryName(query.country)
      : undefined;
  return where ? `${what} in ${where}` : what;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const query = parseDirectoryQuery(await searchParams);
  return {
    title: `${describe(query)} · Attendly`,
    description:
      "Find photographers, caterers, DJs, venues and more for your event. Every vendor listed on Attendly is verified.",
    alternates: { canonical: directoryHref({ ...query, q: undefined }) },
    // Listings are meant to be found; a text search's results are only a view of them
    robots: query.q ? { index: false, follow: true } : { index: true, follow: true },
  };
}

/**
 * The public vendor directory (T-807): every published, verified vendor, filtered from the URL
 * so a filtered view can be shared and indexed. With a category, vendors who paid for a
 * placement in it come first, labelled; otherwise the newest first. No sign-in needed
 */
export default async function VendorDirectoryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const query = parseDirectoryQuery(await searchParams);
  const signedIn = getSessionCookie(await headers()) !== null;
  const result = await vendorRepo.list(query, query.page);
  // Everyone on this page of results was shown (T-815)
  await countVendorStat(
    "directoryImpressions",
    result.vendors.map(({ id }) => id),
  );
  const country = vendorCountry(query.country ?? DEFAULT_VENDOR_COUNTRY);
  const heading = describe(query);

  return (
    <main>
      <section className="bg-ink px-6 pb-12 text-paper">
        <SiteHeader signedIn={signedIn} current="vendors" />
        <div className="mx-auto max-w-[1200px] pt-8">
          <p className="mb-2.5 font-mono text-[13px] text-mist">
            Every vendor listed is verified by Attendly
          </p>
          <h1 className="max-w-[820px] font-display text-[clamp(2.75rem,6vw,5rem)] leading-[0.98] font-extrabold tracking-tight text-balance">
            Find the people who make the day.
          </h1>

          {/* A plain GET form: filters live in the URL and work without JavaScript */}
          <form
            action="/vendors"
            role="search"
            className="mt-8 grid max-w-[960px] gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]"
          >
            <label className="sm:col-span-2 lg:col-span-1">
              <span className="sr-only">Search vendors</span>
              <input
                type="search"
                name="q"
                defaultValue={query.q}
                maxLength={Q_MAX}
                placeholder="Search by name or specialty"
                className="h-13 w-full rounded-full border-0 bg-card px-5 text-ink"
              />
            </label>
            <label>
              <span className="sr-only">Category</span>
              <select
                name="category"
                defaultValue={query.category ? categorySlug(query.category) : ""}
                className={cn(selectClass, "rounded-full")}
              >
                <option value="">All categories</option>
                {VENDOR_CATEGORIES.map(({ slug, label }) => (
                  <option key={slug} value={slug}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">{country?.regionLabel ?? "Region"}</span>
              <select
                name="region"
                defaultValue={query.region ?? ""}
                className={cn(selectClass, "rounded-full")}
              >
                <option value="">
                  All of {countryName(country?.code ?? DEFAULT_VENDOR_COUNTRY)}
                </option>
                {country?.regions.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Kind of event</span>
              <select
                name="eventType"
                defaultValue={query.eventType?.toLowerCase() ?? ""}
                className={cn(selectClass, "rounded-full")}
              >
                <option value="">Any event</option>
                {DIRECTORY_EVENT_TYPES.map(({ value, label }) => (
                  <option key={value} value={value.toLowerCase()}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonClasses({ className: "min-h-13" })}>
              Search
            </button>
          </form>
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-6 pt-8 pb-18">
        <nav aria-label="Categories" className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1">
          {[{ value: undefined, label: "All" }, ...VENDOR_CATEGORIES].map(({ value, label }) => {
            const active = query.category === value;
            return (
              <Link
                key={label}
                href={directoryHref({ ...query, category: value, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-full border-[1.5px] px-4 text-[15px] font-semibold whitespace-nowrap",
                  active ? "border-ink bg-ink text-paper" : "border-line bg-card",
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-7 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-3xl font-extrabold tracking-tight">
            {heading}
            {query.q && <span className="text-slate"> matching “{query.q}”</span>}
          </h2>
          <p className="font-mono text-sm text-slate">
            {result.total} {result.total === 1 ? "vendor" : "vendors"}
            {query.category ? " · sponsored first, then newest" : " · newest first"}
          </p>
        </div>

        {result.total === 0 ? (
          <div className="mt-4 rounded-[24px] border-2 border-dashed border-line bg-card px-6 py-14 text-center">
            {query.q ? (
              <>
                <h3 className="font-display text-3xl font-extrabold tracking-tight">
                  No vendors match “{query.q}”
                </h3>
                <p className="mt-2 mb-5 text-slate">
                  Check the spelling, or search for something broader.
                </p>
                <Link
                  href={directoryHref({ ...query, q: undefined, page: 1 })}
                  className={buttonClasses({ variant: "outline" })}
                >
                  Clear the search
                </Link>
              </>
            ) : (
              <>
                <h3 className="font-display text-3xl font-extrabold tracking-tight">
                  {hasFilters(query)
                    ? `No ${heading.charAt(0).toLowerCase()}${heading.slice(1)} yet`
                    : "No vendors yet"}
                </h3>
                <p className="mt-2 mb-5 text-slate">
                  {hasFilters(query)
                    ? "Try another category or state, or be the first to list here."
                    : "Be the first to list your business."}
                </p>
                <Link href="/dashboard/vendor/new" className={buttonClasses()}>
                  List your business
                </Link>
              </>
            )}
          </div>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.vendors.map((vendor) => (
              <li key={vendor.id} className="grid">
                <VendorCardView vendor={vendor} headingLevel={3} />
              </li>
            ))}
            {result.page === result.pageCount && (
              <li className="grid">
                <Link
                  href="/dashboard/vendor/new"
                  className="flex min-h-[260px] flex-col justify-end rounded-[24px] bg-lime p-6 text-ink transition-transform hover:-translate-y-1"
                >
                  <span className="font-mono text-[13px]">Are you a vendor?</span>
                  <span className="mt-1.5 font-display text-[30px] leading-[1.05] font-extrabold tracking-tight">
                    List your business and get found here.
                  </span>
                  <span className="mt-3.5 font-semibold underline underline-offset-4">
                    Become a vendor
                  </span>
                </Link>
              </li>
            )}
          </ul>
        )}

        {result.pageCount > 1 && (
          <nav
            aria-label="Pages"
            className="mt-8 flex flex-wrap items-center justify-center gap-3 text-[15px]"
          >
            {result.page > 1 && (
              <Link
                href={directoryHref({ ...query, page: result.page - 1 })}
                rel="prev"
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                Previous
              </Link>
            )}
            <span className="text-slate">
              Page {result.page} of {result.pageCount}
            </span>
            {result.page < result.pageCount && (
              <Link
                href={directoryHref({ ...query, page: result.page + 1 })}
                rel="next"
                className={buttonClasses({ variant: "outline", size: "sm" })}
              >
                Next
              </Link>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}
