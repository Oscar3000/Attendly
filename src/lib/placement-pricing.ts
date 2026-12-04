/**
 * Buying placements (T-814a): the price, how many months an order can buy, and which months an
 * order covers. Shared by the promote page (a preview) and placementOrderRepo (the real thing)
 *
 * One flat monthly price per currency for every category, for now. A per-category table can
 * replace PLACEMENT_MONTHLY_PRICE later without touching orders: each order keeps the price it
 * was sold at
 */
import { addMonths, monthKeyOf, monthLabel, monthRange } from "./placement-months";

// Minor units (kobo for NGN): ₦25,000 a month
export const PLACEMENT_MONTHLY_PRICE: Readonly<Record<string, number>> = { NGN: 2_500_000 };

export const ORDER_MONTHS_MAX = 6;
// How long the transfer instructions stay up; a late payment can still be confirmed
export const ORDER_EXPIRY_DAYS = 7;

export const placementPrice = (currency: string): number | undefined =>
  PLACEMENT_MONTHLY_PRICE[currency];

// "₦25,000" (whole units shown without decimals)
export function formatMoney(minor: number, currency: string): string {
  const major = minor / 100;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

// The months a placement touches, by key: one that ends at midnight on the 1st doesn't touch
// that month
export function monthsTouched(startsAt: Date, endsAt: Date): string[] {
  const last = monthKeyOf(new Date(endsAt.getTime() - 1));
  const months: string[] = [];
  for (let key = monthKeyOf(startsAt); key <= last; key = addMonths(key, 1)) months.push(key);
  return months;
}

/**
 * The months an order for `count` months covers: the first `count` months from `first` (this
 * month, or next month with startNextMonth) that the vendor doesn't already have in that
 * category, so a renewal stacks after what they have and fills gaps around a free month
 */
export function orderMonths(
  now: Date,
  count: number,
  startNextMonth: boolean,
  covered: Iterable<string>,
): string[] {
  const taken = new Set(covered);
  const months: string[] = [];
  for (let key = addMonths(monthKeyOf(now), startNextMonth ? 1 : 0); months.length < count; ) {
    if (!taken.has(key)) months.push(key);
    key = addMonths(key, 1);
  }
  return months;
}

/**
 * What one of those months runs for: the whole month, except the current one, which runs from
 * `now` (when the payment is confirmed)
 */
export function placementRange(key: string, now: Date): { startsAt: Date; endsAt: Date } {
  const range = monthRange(key);
  return { startsAt: range.startsAt < now ? now : range.startsAt, endsAt: range.endsAt };
}

// "December 2026", "December 2026 and January 2027", "December 2026 to February 2027"
export function describeMonths(months: string[]): string {
  if (months.length === 0) return "";
  const labels = months.map(monthLabel);
  const consecutive = months.every((key, i) => i === 0 || addMonths(months[i - 1]!, 1) === key);
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  if (consecutive) return `${labels[0]} to ${labels.at(-1)}`;
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}
