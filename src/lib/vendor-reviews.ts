/**
 * Vendor reviews (T-817): limits and how ratings read, shared by the review form, the vendor's
 * page, directory cards and the server
 */
export const REVIEW_TEXT_MIN = 20;
export const REVIEW_TEXT_MAX = 2000;
// The vendor's one reply (T-817b)
export const REPLY_MAX = 1000;
// How far back an outside review's event may be
export const REVIEW_EVENT_YEARS_MAX = 5;
// Reviews shown on a vendor's page before "Show all"; all of them is capped too
export const REVIEWS_SHOWN = 10;
export const REVIEWS_SHOWN_MAX = 100;

// What a vendor's reviews add up to; verified counts reviews from Attendly bookings
export interface RatingSummary {
  average: number;
  count: number;
  verified: number;
}

const one = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// 4.6
export const formatRating = (average: number): string => one.format(average);

// "4.6 · 23 reviews · 9 verified Attendly bookings"
export function ratingLine({ average, count, verified }: RatingSummary): string {
  const parts = [formatRating(average), count === 1 ? "1 review" : `${count} reviews`];
  if (verified > 0) {
    parts.push(
      verified === 1 ? "1 verified Attendly booking" : `${verified} verified Attendly bookings`,
    );
  }
  return parts.join(" · ");
}

// "Ngozi Adeyemi" -> "Ngozi A.": enough to be a person, not enough to find them
export function reviewerName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1)?.[0];
  return [first || "Someone", last && `${last.toUpperCase()}.`].filter(Boolean).join(" ");
}

// What an outside review's event was, and how a review names it ("Wedding, May 2027")
export const REVIEW_EVENT_TYPES = [
  { value: "WEDDING", label: "Wedding" },
  { value: "BIRTHDAY", label: "Birthday" },
  { value: "CORPORATE", label: "Corporate event" },
  { value: "OTHER", label: "Other event" },
] as const;

export const reviewEventTypeLabel = (value: string): string =>
  REVIEW_EVENT_TYPES.find((type) => type.value === value)?.label ?? "Event";

// Hiding a review (T-817c): the operator's reason, which the review's author sees
export const HIDE_REASON_MAX = 500;

// The abuse flag (T-817c): reviews from accounts at most this old when they wrote them...
export const NEW_ACCOUNT_DAYS = 7;
// ...this many of them for one vendor within NEW_ACCOUNT_DAYS of each other
export const NEW_ACCOUNT_FLAG_MIN = 3;

const DAY = 24 * 60 * 60 * 1000;

export interface FlagCandidate {
  id: string;
  createdAt: Date;
  authorCreatedAt: Date;
}

/**
 * Which of one vendor's reviews the new-accounts flag marks: each written by an account at most
 * a week old, in a run of three or more such reviews within a week of each other. A host's
 * friends signing up to praise them looks like this; so does a rival's sock puppets
 */
export function newAccountReviewIds(reviews: FlagCandidate[]): Set<string> {
  const window = NEW_ACCOUNT_DAYS * DAY;
  const fresh = reviews
    .filter((review) => review.createdAt.getTime() - review.authorCreatedAt.getTime() <= window)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const flagged = new Set<string>();
  let start = 0;
  for (let end = 0; end < fresh.length; end++) {
    while (fresh[end]!.createdAt.getTime() - fresh[start]!.createdAt.getTime() > window) start++;
    if (end - start + 1 >= NEW_ACCOUNT_FLAG_MIN) {
      for (let i = start; i <= end; i++) flagged.add(fresh[i]!.id);
    }
  }
  return flagged;
}
