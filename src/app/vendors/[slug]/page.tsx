import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getVendorPage,
  previewReason,
  type VendorPage as VendorPageData,
} from "@/server/vendors/public-vendor";
import { excerptOf } from "@/server/repositories/vendor.repo";
import { SiteHeader } from "@/components/vendors/site-header";
import { VendorGallery } from "@/components/vendors/vendor-gallery";
import { AvailabilityStrip } from "@/components/vendors/availability-strip";
import { InquiryForm } from "@/components/vendors/inquiry-form";
import { ReportListing } from "@/components/vendors/report-listing";
import { inquiryEventOptions } from "@/server/vendors/vendor-inquiries";
import { reviewFormState } from "@/server/vendors/vendor-reviews";
import { vendorReviewRepo } from "@/server/repositories/vendor-review.repo";
import { VendorReviews } from "@/components/vendors/vendor-reviews";
import { REVIEWS_SHOWN, REVIEWS_SHOWN_MAX } from "@/lib/vendor-reviews";
import { localDate } from "@/lib/vendor-bookings";
import { countVendorStat } from "@/server/vendors/vendor-stats";
import { AVAILABILITY_MONTHS } from "@/lib/vendor-bookings";
import { buttonClasses } from "@/components/ui/button";
import { PRICE_BANDS, categoryLabel } from "@/lib/vendor-categories";
import { regionName, vendorCountry } from "@/lib/vendor-countries";
import { DIRECTORY_EVENT_TYPES, directoryHref } from "@/lib/vendor-directory";
import { formatDate } from "@/lib/utils";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = await getVendorPage((await params).slug);
  if (!page) return { title: "Vendor not found · Attendly", robots: { index: false } };
  const { profile, listed } = page;
  const where = regionName(profile.country, profile.region);
  return {
    title: `${profile.businessName} · ${categoryLabel(profile.category)} in ${where} · Attendly`,
    description: excerptOf(profile.description, 160),
    alternates: { canonical: `/vendors/${profile.slug}` },
    // A preview is for its owner and operators only
    robots: listed ? { index: true, follow: true } : { index: false, follow: false },
  };
}

// The reviews section (T-817): the summary, the first few reviews (or all, up to a cap) and
// what the viewer can write
async function reviewsFor(
  profile: VendorPageData["profile"],
  viewer: VendorPageData["viewer"],
  all: boolean,
) {
  const now = new Date();
  const [summaries, reviews, form] = await Promise.all([
    vendorReviewRepo.summaries([profile.id], now),
    // The viewer's own hidden reviews too, so they see why (T-817c)
    vendorReviewRepo.listForVendor(
      profile.id,
      all ? REVIEWS_SHOWN_MAX : REVIEWS_SHOWN,
      now,
      viewer?.id,
    ),
    reviewFormState(viewer, profile, now),
  ]);
  const summary = summaries.get(profile.id) ?? null;
  return {
    summary,
    reviews,
    showAllHref:
      !all && summary && summary.count > reviews.length
        ? `/vendors/${profile.slug}?reviews=all#reviews`
        : null,
    form,
    today: localDate(now, vendorCountry(profile.country)?.timeZone ?? "UTC"),
  };
}

const firstOf = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

// The vendor's own link out: a new tab, and no endorsement passed to it
const outbound = { target: "_blank", rel: "noopener nofollow ugc" } as const;
const digits = (phone: string) => phone.replace(/\D/g, "");

/**
 * A vendor's public page (T-808): photos, what they do, where, their price band, the verified
 * mark with its date, taken days when the vendor shows them (T-810), and how to reach them. Anything not listed publicly is a 404, except to
 * its owner and operators, who see it with a preview banner
 */
export default async function VendorPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams?: SearchParams;
}) {
  const page = await getVendorPage((await params).slug);
  if (!page) notFound();
  const {
    profile,
    imageIds,
    listed,
    ownerViewing,
    operatorViewing,
    signedIn,
    availability,
    viewer,
  } = page;
  // A view is someone else looking at the listed page (T-815), not its owner or staff
  if (listed && !ownerViewing && !operatorViewing)
    await countVendorStat("profileViews", [profile.id]);

  const region = regionName(profile.country, profile.region);
  const band = PRICE_BANDS.find(({ band }) => band === profile.priceBand);
  const symbol = vendorCountry(profile.country)?.currencySymbol ?? "";
  const contacts: { label: string; detail: string; href: string; external: boolean }[] = [];
  // Numbers only when the vendor chose to show them; otherwise hosts use the inquiry form
  if (profile.showPhonePublicly && profile.whatsapp) {
    contacts.push({
      label: "WhatsApp",
      detail: profile.whatsapp,
      href: `https://wa.me/${digits(profile.whatsapp)}`,
      external: true,
    });
  }
  if (profile.showPhonePublicly && profile.phone) {
    contacts.push({
      label: "Call",
      detail: profile.phone,
      href: `tel:${profile.phone}`,
      external: false,
    });
  }
  if (profile.website) {
    contacts.push({
      label: "Website",
      detail: new URL(profile.website).host.replace(/^www\./, ""),
      href: profile.website,
      external: true,
    });
  }
  if (profile.instagram) {
    contacts.push({
      label: "Instagram",
      detail: `@${profile.instagram}`,
      href: `https://www.instagram.com/${profile.instagram}/`,
      external: true,
    });
  }

  return (
    <main>
      <div className="bg-ink px-6 text-paper">
        <SiteHeader signedIn={signedIn} current="vendors" />
      </div>

      {!listed && (
        <div role="status" className="bg-ember px-6 py-3 text-ink">
          <p className="mx-auto max-w-[1200px] font-semibold">
            Preview, not published. {previewReason(profile)} Only{" "}
            {ownerViewing ? "you" : "its owner"} and Attendly staff can see this page.
            {ownerViewing && (
              <>
                {" "}
                <Link href="/dashboard/vendor/profile" className="underline">
                  Edit your profile
                </Link>
              </>
            )}
          </p>
        </div>
      )}

      <div className="mx-auto max-w-[1200px] px-6 pt-8 pb-18">
        <Link
          href={directoryHref({ category: profile.category, page: 1 })}
          className="inline-flex min-h-11 items-center font-medium"
        >
          ← {categoryLabel(profile.category)} vendors
        </Link>

        {imageIds.length > 0 && (
          <div className="mt-3">
            <VendorGallery imageIds={imageIds} businessName={profile.businessName} />
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-[720px]">
            <ul className="mb-3 flex flex-wrap gap-2" aria-label="Categories">
              {[profile.category, ...profile.secondaryCategories].map((category, index) => (
                <li key={category}>
                  <Link
                    href={directoryHref({
                      category,
                      region: profile.region,
                      country: profile.country,
                      page: 1,
                    })}
                    className={
                      index === 0
                        ? "inline-flex min-h-8 items-center rounded-full bg-ink px-3 font-mono text-[13px] text-paper"
                        : "inline-flex min-h-8 items-center rounded-full bg-sand px-3 font-mono text-[13px]"
                    }
                  >
                    {categoryLabel(category)}
                  </Link>
                </li>
              ))}
              {profile.verifiedAt && (
                <li
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-lime px-3 text-[13px] font-semibold text-ink"
                  title="Attendly checked this business's registration or ID before it was listed"
                >
                  <svg
                    aria-hidden="true"
                    className="size-3"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                  >
                    <path d="M4 12l5 5L20 6" />
                  </svg>
                  Verified {formatDate(profile.verifiedAt, { month: "short", year: "numeric" })}
                </li>
              )}
            </ul>
            <h1 className="font-display text-[clamp(2.5rem,5vw,4rem)] leading-none font-extrabold tracking-tight break-words">
              {profile.businessName}
            </h1>
            <p className="mt-3 text-[17px] text-slate">
              {[region, profile.specialty, profile.serviceArea && `serves ${profile.serviceArea}`]
                .filter(Boolean)
                .join(" · ")}
              {band && (
                <>
                  {" · "}
                  <span className="font-mono text-ink" aria-hidden>
                    {symbol.repeat(band.band)}
                  </span>
                  <span className="sr-only">Price: </span> {band.label}
                </>
              )}
            </p>
          </div>
          {listed && (
            <a href="#contact" className={buttonClasses()}>
              Contact
            </a>
          )}
        </div>

        <div className="mt-10 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex flex-col gap-6">
            <section aria-labelledby="about-heading" className="rounded-[24px] bg-card p-7">
              <h2
                id="about-heading"
                className="mb-3 font-display text-[26px] font-extrabold tracking-tight"
              >
                About
              </h2>
              <p className="whitespace-pre-line text-slate">{profile.description}</p>
              {profile.eventTypes.length > 0 && (
                <>
                  <h3 className="mt-6 mb-2 font-semibold">Works at</h3>
                  <ul className="flex flex-wrap gap-2">
                    {DIRECTORY_EVENT_TYPES.filter(({ value }) =>
                      profile.eventTypes.includes(value),
                    ).map(({ value, label }) => (
                      <li
                        key={value}
                        className="rounded-full border-[1.5px] border-line px-3 py-1.5 text-sm"
                      >
                        {label}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            {availability && (
              <AvailabilityStrip
                takenDays={availability.takenDays}
                today={availability.today}
                months={AVAILABILITY_MONTHS}
              />
            )}
          </div>

          <section
            id="contact"
            aria-labelledby="contact-heading"
            className="rounded-[24px] bg-ink p-7 text-paper lg:sticky lg:top-6"
          >
            <h2
              id="contact-heading"
              className="font-display text-[26px] font-extrabold tracking-tight"
            >
              Get in touch
            </h2>
            {contacts.length > 0 && (
              <>
                <p className="mt-1.5 text-[15px] text-mist">
                  Say you found {profile.businessName} on Attendly.
                </p>
                <ul className="mt-5 grid gap-2.5">
                  {contacts.map((contact) => (
                    <li key={contact.label}>
                      <a
                        href={contact.href}
                        {...(contact.external ? outbound : {})}
                        className={buttonClasses({
                          variant: contact.label === "WhatsApp" ? "primary" : "ghost",
                          className: "w-full justify-between",
                        })}
                      >
                        <span>{contact.label}</span>
                        <span className="truncate font-mono text-sm font-normal">
                          {contact.detail}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {listed ? (
              <InquiryForm
                slug={profile.slug}
                businessName={profile.businessName}
                events={viewer ? await inquiryEventOptions(viewer.id) : []}
                sender={viewer && { name: viewer.name, email: viewer.email }}
              />
            ) : (
              <p className="mt-5 text-[15px] text-mist">
                The inquiry form works once the page is published.
              </p>
            )}
          </section>
        </div>

        {listed && (
          <VendorReviews
            slug={profile.slug}
            businessName={profile.businessName}
            {...await reviewsFor(profile, viewer, (await searchParams)?.reviews === "all")}
            // From "Write a review" on the host's event dashboard (T-817b): that event, picked
            pickedEvent={firstOf((await searchParams)?.event)}
          />
        )}

        {listed && <ReportListing slug={profile.slug} businessName={profile.businessName} />}
      </div>
    </main>
  );
}
