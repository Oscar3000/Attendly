import type { Metadata } from "next";
import Link from "next/link";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { vendorReviewRepo } from "@/server/repositories/vendor-review.repo";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { formatRating, ratingLine, reviewEventTypeLabel, reviewerName } from "@/lib/vendor-reviews";
import { formatEventDate } from "@/lib/timezones";
import { formatDate } from "@/lib/utils";
import { LEGAL } from "@/lib/legal";
import { ReplyForm } from "./reply-form";

export const metadata: Metadata = { title: "Reviews · Attendly" };

/**
 * The vendor's reviews (T-817b): the summary hosts see, then every visible review, the ones
 * waiting for a reply first, each with the one reply the vendor can write
 */
export default async function VendorReviewsPage() {
  const { profile } = await requireVendorProfile();
  const now = new Date();
  const [summaries, reviews] = await Promise.all([
    vendorReviewRepo.summaries([profile.id], now),
    vendorReviewRepo.listForOwner(profile.id, now),
  ]);
  const summary = summaries.get(profile.id);
  const waiting = reviews.filter((review) => !review.vendorReply && !review.hidden).length;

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

        <section aria-labelledby="reviews-heading" className="mt-8 max-w-[820px]">
          <h2 id="reviews-heading" className="font-display text-3xl font-extrabold tracking-tight">
            Reviews
          </h2>
          {summary ? (
            <p className="mt-2 font-mono text-[15px]">
              <span aria-hidden>★ </span>
              {ratingLine(summary)}
              <span className="sr-only">; average {formatRating(summary.average)} out of 5</span>
              {waiting > 0 && <span className="text-slate"> · {waiting} waiting for a reply</span>}
            </p>
          ) : (
            <p className="mt-2 text-[17px]">
              No reviews yet. Anyone who hired you can review you from your page, and hosts who
              booked you through Attendly get a &ldquo;Write a review&rdquo; button once their event
              has passed.
              {profile.status === "PUBLISHED" && (
                <>
                  {" "}
                  <Link href={`/vendors/${profile.slug}#reviews`} className="underline">
                    Share your page with past clients
                  </Link>
                  .
                </>
              )}
            </p>
          )}

          <ul className="mt-6 grid gap-3">
            {reviews.map((review) => (
              <li key={review.id} className="rounded-[22px] bg-card p-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-[15px]">
                    <span aria-hidden>
                      {"★".repeat(review.rating)}
                      <span className="text-mist">{"★".repeat(5 - review.rating)}</span>
                    </span>
                    <span className="sr-only">{review.rating} out of 5</span>
                  </span>
                  {review.verified && (
                    <span className="rounded-full bg-lime px-2.5 py-0.5 text-[13px] font-semibold text-ink">
                      Verified booking
                    </span>
                  )}
                  {review.hidden ? (
                    <span className="rounded-full bg-ink px-2.5 py-0.5 text-[13px] font-semibold text-paper">
                      Hidden by Attendly
                    </span>
                  ) : (
                    !review.vendorReply && (
                      <span className="rounded-full border-[1.5px] border-ink px-2.5 py-0.5 text-[13px] font-semibold">
                        Waiting for a reply
                      </span>
                    )
                  )}
                </div>
                <p className="mt-3 whitespace-pre-line">{review.text}</p>
                <p className="mt-3 text-sm text-slate">
                  {reviewerName(review.authorName)}
                  {review.eventType && ` · ${reviewEventTypeLabel(review.eventType)}`}
                  {review.eventDate &&
                    `, ${formatDate(review.eventDate, { month: "long", year: "numeric", timeZone: "UTC" })}`}{" "}
                  · reviewed {formatEventDate(review.createdAt, "UTC")}
                </p>
                {review.hidden ? (
                  <p className="mt-4 text-sm text-slate">
                    It isn&apos;t on your page or in your rating, so there&apos;s nothing to reply
                    to. Think it was hidden by mistake? Email{" "}
                    <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
                      {LEGAL.contactEmail}
                    </a>
                    .
                  </p>
                ) : review.vendorReply ? (
                  <div className="mt-4 border-l-[3px] border-line pl-4">
                    <p className="text-sm font-semibold">
                      Your reply
                      {review.vendorRepliedAt &&
                        `, ${formatEventDate(review.vendorRepliedAt, "UTC")}`}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-[15px] text-slate">
                      {review.vendorReply}
                    </p>
                  </div>
                ) : (
                  <ReplyForm reviewId={review.id} />
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
