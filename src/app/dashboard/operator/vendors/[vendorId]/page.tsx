import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOperator } from "@/server/auth/require-operator";
import { reportRepo } from "@/server/repositories/report.repo";
import { vendorReviewRepo, type OperatorReview } from "@/server/repositories/vendor-review.repo";
import {
  REVOCABLE,
  SUSPENDABLE,
  operatorVendorRepo,
} from "@/server/repositories/operator-vendor.repo";
import { ModerationForm } from "@/components/operator/vendor-moderation-forms";
import { VENDOR_STATUS_LABELS } from "@/components/vendor/vendor-steps";
import { roleHasPermission } from "@/lib/operator-roles";
import { categoryLabel } from "@/lib/vendor-categories";
import { countryName, regionName } from "@/lib/vendor-countries";
import { formatDate } from "@/lib/utils";
import {
  HIDE_REASON_MAX,
  NEW_ACCOUNT_DAYS,
  reviewEventTypeLabel,
  reviewerName,
} from "@/lib/vendor-reviews";
import {
  hideReview,
  reinstateVendor,
  revokeVerification,
  suspendVendor,
  unhideReview,
} from "../actions";

export const metadata: Metadata = { title: "Vendor · Operator console" };

/**
 * One vendor (T-813): where their listing stands, and for admins and owners the moderation
 * moves its status allows; their reviews, which admins and owners can hide (T-817c). Support
 * reads only
 */
export default async function OperatorVendorPage({
  params,
}: {
  params: Promise<{ vendorId: string }>;
}) {
  const operator = await requireOperator({ vendor: ["read"] });
  const vendor = await operatorVendorRepo.findById((await params).vendorId);
  if (!vendor) notFound();
  const [newReports, reviews] = await Promise.all([
    reportRepo.countNew(vendor.profile.id),
    vendorReviewRepo.listForOperator(vendor.profile.id),
  ]);
  const { profile } = vendor;
  const canSuspend = roleHasPermission(operator.role, { vendor: ["suspend"] });
  const canRevoke = roleHasPermission(operator.role, { vendor: ["verify"] });
  const canOpenUsers = roleHasPermission(operator.role, { user: ["get"] });
  const own = vendor.ownerId === operator.user.id;

  const facts = [
    `${categoryLabel(profile.category)} · ${regionName(profile.country, profile.region)}, ${countryName(profile.country)}`,
    `Created ${formatDate(vendor.createdAt)}`,
    profile.verifiedAt ? `verified ${formatDate(profile.verifiedAt)}` : "never verified",
    `${vendor.inquiries} ${vendor.inquiries === 1 ? "inquiry" : "inquiries"}`,
    `${vendor.images} ${vendor.images === 1 ? "photo" : "photos"}`,
    `${vendor.activePlacements} active ${vendor.activePlacements === 1 ? "placement" : "placements"}`,
  ];

  return (
    <>
      <Link
        href="/dashboard/operator/vendors"
        className="inline-flex min-h-11 items-center font-medium"
      >
        ← Vendors
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[13px] text-slate">/vendors/{profile.slug}</p>
          <h1 className="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight break-words">
            {profile.businessName}
          </h1>
          <p className="mt-2 text-slate">{facts.join(" · ")}</p>
          <p className="mt-1 text-[15px]">
            Owner:{" "}
            {canOpenUsers ? (
              <Link href={`/dashboard/operator/users/${vendor.ownerId}`} className="underline">
                {vendor.ownerName} ({vendor.ownerEmail})
              </Link>
            ) : (
              `${vendor.ownerName} (${vendor.ownerEmail})`
            )}
          </p>
        </div>
        <span className="rounded-full bg-ink px-3 py-1 font-mono text-xs text-paper">
          {VENDOR_STATUS_LABELS[profile.status]}
        </span>
      </div>

      <div className="mt-6 grid max-w-[720px] gap-4">
        <p>
          <Link href={`/vendors/${profile.slug}`} className="font-semibold underline">
            Open their page
          </Link>{" "}
          <span className="text-slate">(operators see it in any status, as a preview)</span>
        </p>

        {newReports > 0 && (
          <p className="font-semibold">
            <Link href={`/dashboard/operator/reports?vendor=${profile.id}`} className="underline">
              {newReports} new {newReports === 1 ? "report" : "reports"} about this listing
            </Link>
          </p>
        )}

        {profile.status === "SUSPENDED" && profile.suspensionReason && (
          <section
            aria-labelledby="suspension-heading"
            className="rounded-2xl bg-ink p-5 text-paper"
          >
            <h2 id="suspension-heading" className="font-semibold">
              Suspended
            </h2>
            <p className="mt-1 text-[15px] text-mist">{profile.suspensionReason}</p>
          </section>
        )}

        {own && (canSuspend || canRevoke) && (
          <p className="font-semibold">
            This is your own business. Another operator must moderate it.
          </p>
        )}

        {!own && canSuspend && SUSPENDABLE.includes(profile.status) && (
          <ModerationForm
            id="suspend"
            heading="Suspend this listing"
            explanation="It leaves the directory, the homepage and its page at once. The vendor sees the reason on their dashboard and is emailed."
            action={suspendVendor.bind(null, profile.id)}
            submit="Suspend"
            withReason
          />
        )}
        {!own && canSuspend && profile.status === "SUSPENDED" && (
          <ModerationForm
            id="reinstate"
            heading="Lift the suspension"
            explanation={
              profile.verifiedAt
                ? "The business stays verified; the vendor publishes again themselves."
                : "The business was never verified, so it goes back to a draft and must be verified first."
            }
            action={reinstateVendor.bind(null, profile.id)}
            submit="Reinstate"
            withReason={false}
          />
        )}
        {!own && canRevoke && REVOCABLE.includes(profile.status) && (
          <ModerationForm
            id="revoke"
            heading="Revoke verification"
            explanation="The listing leaves the directory and goes back to the verification queue. The vendor must upload their documents again."
            action={revokeVerification.bind(null, profile.id)}
            submit="Revoke verification"
            withReason
          />
        )}
      </div>

      <section id="reviews" aria-labelledby="reviews-heading" className="mt-10 max-w-[820px]">
        <h2 id="reviews-heading" className="font-display text-2xl font-extrabold tracking-tight">
          Reviews
        </h2>
        <p className="mt-1 text-[15px] text-slate">
          Newest first, hidden ones included.{" "}
          {reviews.some((review) => review.newAccount) &&
            `"New accounts" marks runs of three or more reviews within a week from accounts at most ${NEW_ACCOUNT_DAYS} days old.`}
        </p>
        {reviews.length === 0 ? (
          <p className="mt-3 text-slate">No reviews yet.</p>
        ) : (
          <ol className="mt-4 grid gap-3">
            {reviews.map((review) => (
              <li key={review.id} id={`review-${review.id}`}>
                <ConsoleReview
                  review={review}
                  canModerate={canSuspend && !own}
                  canOpenUsers={canOpenUsers}
                />
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

function ConsoleReview({
  review,
  canModerate,
  canOpenUsers,
}: {
  review: OperatorReview;
  canModerate: boolean;
  canOpenUsers: boolean;
}) {
  const event = [
    review.eventType && reviewEventTypeLabel(review.eventType),
    review.eventDate &&
      formatDate(review.eventDate, { month: "long", year: "numeric", timeZone: "UTC" }),
  ]
    .filter(Boolean)
    .join(", ");
  const author = `${review.authorName} (${review.authorEmail})`;

  return (
    <article className="rounded-2xl border-[1.5px] border-line bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[15px]">
          <span aria-hidden>{"★".repeat(review.rating)}</span>
          <span className="sr-only">{review.rating} out of 5</span>
        </span>
        {review.verified && (
          <span className="rounded-full bg-lime px-2.5 py-0.5 text-[13px] font-semibold text-ink">
            Verified booking
          </span>
        )}
        {review.newAccount && (
          <span className="rounded-full border-[1.5px] border-ember px-2.5 py-0.5 text-[13px] font-semibold">
            New accounts
          </span>
        )}
        {review.hidden && (
          <span className="rounded-full bg-ink px-2.5 py-0.5 text-[13px] font-semibold text-paper">
            Hidden
          </span>
        )}
      </div>
      <p className="mt-2 whitespace-pre-line break-words">{review.text}</p>
      <p className="mt-2 text-sm text-slate">
        Shown as {reviewerName(review.authorName)} · by{" "}
        {canOpenUsers ? (
          <Link href={`/dashboard/operator/users/${review.authorUserId}`} className="underline">
            {author}
          </Link>
        ) : (
          author
        )}
        , account created {formatDate(review.authorCreatedAt)}
        {event && ` · ${event}`} · written {formatDate(review.createdAt)}
      </p>
      {review.vendorReply && (
        <p className="mt-2 border-l-[3px] border-line pl-3 text-sm whitespace-pre-line">
          Vendor&apos;s reply: {review.vendorReply}
        </p>
      )}
      {review.hidden && (
        <p className="mt-2 text-sm">
          Hidden {review.hiddenAt && formatDate(review.hiddenAt)}: {review.hiddenReason}
        </p>
      )}
      {canModerate && (
        <div className="mt-3">
          {review.hidden ? (
            <ModerationForm
              id={`unhide-${review.id}`}
              heading="Show it again"
              explanation="It goes back on the vendor's page and counts in their rating."
              action={unhideReview.bind(null, review.id)}
              submit="Show again"
              withReason={false}
            />
          ) : (
            <ModerationForm
              id={`hide-${review.id}`}
              heading="Hide this review"
              explanation="It leaves the vendor's page, their rating and the directory. Its author still sees it, with your reason; the vendor sees it marked hidden."
              action={hideReview.bind(null, review.id)}
              submit="Hide review"
              withReason
              reasonHint="the review's author sees this"
              maxReason={HIDE_REASON_MAX}
            />
          )}
        </div>
      )}
    </article>
  );
}
