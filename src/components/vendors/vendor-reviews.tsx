import Link from "next/link";
import type { PublicReview } from "@/server/repositories/vendor-review.repo";
import type { ReviewFormState } from "@/server/vendors/vendor-reviews";
import {
  REVIEW_EVENT_TYPES,
  formatRating,
  ratingLine,
  reviewEventTypeLabel,
  reviewerName,
  type RatingSummary,
} from "@/lib/vendor-reviews";
import { formatEventDate } from "@/lib/timezones";
import { formatDate } from "@/lib/utils";
import { ReviewForm } from "./review-form";
import { ReportListing } from "./report-listing";

interface VendorReviewsProps {
  slug: string;
  businessName: string;
  summary: RatingSummary | null;
  reviews: PublicReview[];
  // Whether there are more than shown, and the link to show them all
  showAllHref: string | null;
  form: ReviewFormState;
  today: string;
  // An Attendly event to start the form on, when it's one of theirs to review
  pickedEvent?: string | undefined;
}

// "Wedding, May 2027"
const eventLine = (review: PublicReview) =>
  [
    review.eventType && reviewEventTypeLabel(review.eventType),
    review.eventDate &&
      formatDate(review.eventDate, { month: "long", year: "numeric", timeZone: "UTC" }),
  ]
    .filter(Boolean)
    .join(", ");

function Stars({ rating }: { rating: number }) {
  return (
    <span className="font-mono text-[15px]">
      <span aria-hidden>
        {"★".repeat(rating)}
        <span className="text-mist">{"★".repeat(5 - rating)}</span>
      </span>
      <span className="sr-only">{rating} out of 5</span>
    </span>
  );
}

/**
 * Reviews on a vendor's page (T-817): the average with the verified count, the reviews
 * (verified Attendly bookings first, then the newest), each with the vendor's reply, and the
 * form to write one, or why it isn't offered
 */
export function VendorReviews({
  slug,
  businessName,
  summary,
  reviews,
  showAllHref,
  form,
  today,
  pickedEvent,
}: VendorReviewsProps) {
  return (
    <section id="reviews" aria-labelledby="reviews-heading" className="mt-10 scroll-mt-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="reviews-heading" className="font-display text-[26px] font-extrabold tracking-tight">
          Reviews
        </h2>
        {summary ? (
          <p className="font-mono text-[15px]">
            <span aria-hidden>★ </span>
            {ratingLine(summary)}
            <span className="sr-only">; average {formatRating(summary.average)} out of 5</span>
          </p>
        ) : (
          <p className="text-slate">No reviews yet.</p>
        )}
      </div>

      <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {reviews.length > 0 && (
            <ul className="grid gap-3">
              {reviews.map((review) => (
                <li key={review.id} className="rounded-[22px] bg-card p-6">
                  {review.hidden && (
                    // Only ever the viewer's own review (T-817c)
                    <p className="mb-3 rounded-xl bg-paper p-3 text-[15px]">
                      <span className="font-semibold">Only you can see this review.</span> Attendly
                      hid it: {review.hiddenReason}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Stars rating={review.rating} />
                    {review.verified && (
                      <span
                        className="rounded-full bg-lime px-2.5 py-0.5 text-[13px] font-semibold text-ink"
                        title="They hired this vendor for an event on Attendly, and the vendor accepted"
                      >
                        Verified booking
                      </span>
                    )}
                  </div>
                  <p className="mt-3 whitespace-pre-line">{review.text}</p>
                  <p className="mt-3 text-sm text-slate">
                    {reviewerName(review.authorName)}
                    {eventLine(review) && ` · ${eventLine(review)}`} · reviewed{" "}
                    {formatEventDate(review.createdAt, "UTC")}
                  </p>
                  {review.vendorReply && (
                    <div className="mt-4 border-l-[3px] border-line pl-4">
                      <p className="text-sm font-semibold">Reply from {businessName}</p>
                      <p className="mt-1 whitespace-pre-line text-[15px] text-slate">
                        {review.vendorReply}
                      </p>
                    </div>
                  )}
                  {!review.hidden && (
                    <ReportListing
                      slug={slug}
                      businessName={businessName}
                      review={{ id: review.id, authorName: reviewerName(review.authorName) }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {showAllHref && (
            <Link
              href={showAllHref}
              className="mt-4 inline-flex min-h-11 items-center font-semibold underline"
            >
              Show all {summary?.count} reviews
            </Link>
          )}
        </div>

        <div>
          {form.kind === "open" ? (
            <ReviewForm
              slug={slug}
              businessName={businessName}
              outside={form.outside}
              events={form.events.map((event) => ({
                eventVendorId: event.eventVendorId,
                label: `${event.title} · ${formatEventDate(event.date, event.timezone)}`,
              }))}
              today={today}
              eventTypes={[...REVIEW_EVENT_TYPES]}
              picked={pickedEvent}
            />
          ) : (
            form.kind !== "own" && (
              <p className="rounded-[22px] bg-card p-6 text-[15px]">
                {form.kind === "signed-out" && (
                  <>
                    Hired {businessName}?{" "}
                    <Link href={`/login?next=/vendors/${slug}`} className="font-semibold underline">
                      Log in to write a review
                    </Link>
                    .
                  </>
                )}
                {form.kind === "unverified" &&
                  "Verify your email address to write a review: we sent you a link when you signed up."}
                {form.kind === "done" && `Thanks for reviewing ${businessName}.`}
              </p>
            )
          )}
        </div>
      </div>
    </section>
  );
}
