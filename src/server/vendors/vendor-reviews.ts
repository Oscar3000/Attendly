/**
 * Writing a vendor review (T-817): any signed-in account with a verified email except the
 * vendor's own, on a listed vendor only. A review about one of the author's Attendly events the
 * vendor accepted, once it has passed, is a verified booking; any other review says when and
 * what kind of event it was. Limited per author, in memory like inquiries (one app instance)
 */
import "server-only";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/http/errors";
import { createRequestLimiter } from "@/server/http/rate-limit";
import type { CurrentUser } from "@/server/auth/current-user";
import {
  vendorReviewRepo,
  type ReviewableEvent,
  type VendorReview,
} from "@/server/repositories/vendor-review.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import type { ReviewInput } from "@/server/validation/vendor-inquiry.schemas";
import {
  NEW_ACCOUNT_DAYS,
  REVIEW_EVENT_YEARS_MAX,
  newAccountReviewIds,
} from "@/lib/vendor-reviews";
import { absoluteUrl } from "@/lib/utils";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { newAccountReviewsEmail, reviewReplyEmail, sendVendorEmails } from "./vendor-emails";
import { utcToZonedLocal } from "@/lib/timezones";

const DAY = 24 * 60 * 60 * 1000;
// Someone reviewing the vendors from their wedding writes a handful; a script writes more
export const perAuthorLimiter = createRequestLimiter({
  name: "review-author",
  max: 5,
  windowMs: DAY,
});

// What the review form on a vendor's page offers the person looking at it
export type ReviewFormState =
  | { kind: "signed-out" }
  | { kind: "own" }
  | { kind: "unverified" }
  | { kind: "done" }
  | { kind: "open"; outside: boolean; events: ReviewableEvent[] };

export async function reviewFormState(
  viewer: Pick<CurrentUser, "id" | "emailVerified"> | null,
  profile: VendorProfile,
  now = new Date(),
): Promise<ReviewFormState> {
  if (!viewer) return { kind: "signed-out" };
  if (viewer.id === profile.userId) return { kind: "own" };
  if (!viewer.emailVerified) return { kind: "unverified" };
  const [general, events] = await Promise.all([
    vendorReviewRepo.hasGeneralReview(viewer.id, profile.id),
    vendorReviewRepo.reviewableEvents(viewer.id, profile.id, now),
  ]);
  if (general && events.length === 0) return { kind: "done" };
  return { kind: "open", outside: !general, events };
}

const fieldError = (field: string, message: string) =>
  new BadRequestError("Invalid request body", {
    formErrors: [],
    fieldErrors: { [field]: [message] },
  });

export async function writeReview(
  slug: string,
  input: ReviewInput,
  author: CurrentUser,
  now = new Date(),
): Promise<VendorReview> {
  // Listed vendors only: no reviews on a draft, suspended or hidden profile
  const profile = await vendorRepo.getBySlug(slug);
  if (!profile) throw new NotFoundError("Vendor not found");
  if (profile.userId === author.id) throw new ForbiddenError("You can't review your own business");
  if (!author.emailVerified) {
    throw new ForbiddenError("Verify your email address to write a review");
  }
  await perAuthorLimiter.consume(author.id);

  let eventDate: Date | null;
  let eventType: ReviewInput["eventType"];
  if (input.eventVendorId) {
    // Only the author's own past event that this vendor accepted
    const event = (await vendorReviewRepo.reviewableEvents(author.id, profile.id, now)).find(
      ({ eventVendorId }) => eventVendorId === input.eventVendorId,
    );
    if (!event) throw fieldError("eventVendorId", "Choose one of your events, or none");
    eventDate = new Date(`${utcToZonedLocal(event.date, event.timezone).slice(0, 10)}T00:00:00Z`);
    eventType = event.type;
  } else {
    eventDate = new Date(`${input.eventDate}T00:00:00Z`);
    eventType = input.eventType;
    // A day's leeway for time zones ahead of UTC
    if (eventDate.getTime() > now.getTime() + DAY) {
      throw fieldError("eventDate", "Review an event once it has happened");
    }
    const earliest = new Date(now);
    earliest.setUTCFullYear(earliest.getUTCFullYear() - REVIEW_EVENT_YEARS_MAX);
    if (eventDate < earliest) {
      throw fieldError(
        "eventDate",
        `Reviews are for events in the last ${REVIEW_EVENT_YEARS_MAX} years`,
      );
    }
  }

  const review = await vendorReviewRepo.create({
    vendorId: profile.id,
    authorUserId: author.id,
    eventVendorId: input.eventVendorId,
    rating: input.rating,
    text: input.text,
    eventDate,
    eventType,
  });
  if (review === "duplicate") {
    throw new ConflictError(
      input.eventVendorId
        ? "You've already reviewed them for this event"
        : `You've already reviewed ${profile.businessName}`,
    );
  }
  await flagNewAccounts(profile, review.id, now);
  return review;
}

/**
 * The new-accounts flag (T-817c): when this review makes a run of reviews from week-old
 * accounts, the staff who handle reports are emailed, once per run: not when the vendor already
 * had flagged reviews in the past week. The console marks the reviews either way
 */
async function flagNewAccounts(profile: VendorProfile, reviewId: string, now: Date) {
  const week = NEW_ACCOUNT_DAYS * DAY;
  // Two weeks back covers every run the new review can be part of
  const recent = await vendorReviewRepo.flagCandidates(
    profile.id,
    new Date(now.getTime() - 2 * week),
  );
  if (!newAccountReviewIds(recent).has(reviewId)) return;
  const before = newAccountReviewIds(recent.filter(({ id }) => id !== reviewId));
  const alreadyFlagged = recent.some(
    ({ id, createdAt }) => before.has(id) && createdAt.getTime() >= now.getTime() - week,
  );
  if (alreadyFlagged) return;

  const recipients = await operatorUserRepo.staffEmailsWith({ report: ["resolve"] });
  await sendVendorEmails(
    ...recipients.map((to) =>
      newAccountReviewsEmail(
        to,
        profile.businessName,
        absoluteUrl(`/dashboard/operator/vendors/${profile.id}#reviews`),
      ),
    ),
  );
}

/**
 * The vendor's one reply to a review (T-817b), shown under it on their page; the author is
 * emailed. 404 for another vendor's review or a hidden one, 409 once replied
 */
export async function replyToReview(
  profile: VendorProfile,
  reviewId: string,
  reply: string,
): Promise<{ id: string }> {
  const result = await vendorReviewRepo.reply(profile.id, reviewId, reply);
  if (!result.ok) {
    if (result.reason === "missing") throw new NotFoundError("Review not found");
    throw new ConflictError("You've already replied to this review");
  }
  await sendVendorEmails(
    reviewReplyEmail(
      result.review.authorEmail,
      profile.businessName,
      absoluteUrl(`/vendors/${profile.slug}#reviews`),
    ),
  );
  return { id: result.review.id };
}
