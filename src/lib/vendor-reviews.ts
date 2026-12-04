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
