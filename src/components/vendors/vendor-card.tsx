import Link from "next/link";
import type { VendorCategory } from "@/lib/vendor-categories";
import { PRICE_BANDS, categoryLabel } from "@/lib/vendor-categories";
import { regionName, vendorCountry } from "@/lib/vendor-countries";
import { formatRating, type RatingSummary } from "@/lib/vendor-reviews";

// What a card shows: a directory card (VendorCard) with its dates as they arrive
export interface VendorCardData {
  slug: string;
  businessName: string;
  category: VendorCategory;
  specialty: string | null;
  country: string;
  region: string;
  priceBand: number | null;
  excerpt: string;
  coverImageId: string | null;
  sponsored: boolean;
  // Visible reviews (T-817); null without any
  rating: RatingSummary | null;
}

// Two letters for a card without a cover: "Mama T's Kitchen" -> "MT"
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, "")[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "·";

/**
 * A vendor in the directory (T-807) and, later, the landing page's vendor section (T-809):
 * cover, name, the verified mark, category and region, a line about them, and the price band
 */
export function VendorCardView({
  vendor,
  headingLevel = 2,
}: {
  vendor: VendorCardData;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const band = PRICE_BANDS.find(({ band }) => band === vendor.priceBand);
  const symbol = vendorCountry(vendor.country)?.currencySymbol ?? "";

  return (
    <article className="relative flex flex-col overflow-hidden rounded-[24px] bg-card transition-transform hover:-translate-y-1 focus-within:outline-2 focus-within:outline-ink">
      <div className="relative aspect-[16/10] bg-sand">
        {vendor.coverImageId ? (
          // eslint-disable-next-line @next/next/no-img-element -- already resized server-side
          <img
            src={`/uploads/${vendor.coverImageId}.webp`}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="absolute bottom-4 left-5 font-display text-[56px] leading-none font-extrabold tracking-tight text-slate/40"
          >
            {initialsOf(vendor.businessName)}
          </span>
        )}
        {vendor.sponsored && (
          <span className="absolute top-3.5 left-3.5 rounded-full bg-ink px-2.5 py-1 font-mono text-xs text-paper">
            Sponsored
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-5 pt-5 pb-5">
        <div className="flex items-start justify-between gap-3">
          <Heading className="font-display text-[26px] leading-[1.1] font-extrabold tracking-tight break-words">
            {/* The whole card is the link, through this one anchor */}
            <Link
              href={`/vendors/${vendor.slug}`}
              className="after:absolute after:inset-0 focus-visible:outline-none"
            >
              {vendor.businessName}
            </Link>
          </Heading>
          <span
            title="Verified by Attendly: we checked this business's registration or ID before it was listed"
            className="relative z-10 mt-1 grid size-[26px] shrink-0 place-items-center rounded-full bg-lime"
          >
            <svg
              aria-hidden="true"
              className="size-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
            >
              <path d="M4 12l5 5L20 6" />
            </svg>
            <span className="sr-only">Verified by Attendly</span>
          </span>
        </div>
        <p className="font-mono text-[13px] text-slate">
          {categoryLabel(vendor.category)}
          {vendor.specialty && ` · ${vendor.specialty}`} ·{" "}
          {regionName(vendor.country, vendor.region)}
        </p>
        {vendor.rating && (
          <p className="font-mono text-[13px]">
            <span aria-hidden>★ </span>
            {formatRating(vendor.rating.average)}
            <span className="sr-only"> out of 5</span>
            <span className="text-slate">
              {" "}
              · {vendor.rating.count === 1 ? "1 review" : `${vendor.rating.count} reviews`}
              {vendor.rating.verified > 0 && ` · ${vendor.rating.verified} verified`}
            </span>
          </p>
        )}
        {vendor.excerpt && <p className="mt-1 text-[15px] text-slate">{vendor.excerpt}</p>}
        {band && (
          <p className="mt-auto pt-2 font-mono text-sm">
            <span aria-hidden>{symbol.repeat(band.band)}</span>
            <span className="text-slate"> {band.label}</span>
          </p>
        )}
      </div>
    </article>
  );
}
