/**
 * Vendor bookings (T-810): statuses, which days a booking covers, and month grids for the
 * calendar and the public availability strip. Times are stored in UTC with the booking's IANA
 * time zone; days are read on that zone's wall clock. Shared by server and client, so it
 * doesn't import @prisma/client
 */
import { formatEventDateShort, formatEventTime, utcToZonedLocal } from "./timezones";

export type BookingStatus = "INQUIRY" | "TENTATIVE" | "CONFIRMED" | "CANCELLED";

export const BOOKING_STATUSES: { value: BookingStatus; label: string; hint: string }[] = [
  { value: "CONFIRMED", label: "Confirmed", hint: "It's happening" },
  { value: "TENTATIVE", label: "Tentative", hint: "Held, not settled" },
  { value: "INQUIRY", label: "Inquiry", hint: "Someone asked" },
  { value: "CANCELLED", label: "Cancelled", hint: "Not happening" },
];

export const bookingStatusLabel = (status: BookingStatus): string =>
  BOOKING_STATUSES.find(({ value }) => value === status)?.label ?? status;

// Days that count as taken on the public page: held or settled, not asked about or called off
export const TAKEN_STATUSES: readonly BookingStatus[] = ["CONFIRMED", "TENTATIVE"];

export const TITLE_MAX = 120;
export const VENUE_MAX = 200;
export const NOTES_MAX = 2000;
// A booking spans at most two weeks (a festival, a wedding week)
export const MAX_BOOKING_DAYS = 14;
// The upcoming list and the public strip
export const UPCOMING_DAYS = 90;
export const AVAILABILITY_MONTHS = 6;

const DAY = 24 * 60 * 60 * 1000;

// "2026-12-06" + n days, by the calendar (no time zone involved)
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// The local date ("2026-12-06") of an instant in a zone
export const localDate = (instant: Date, timeZone: string): string =>
  utcToZonedLocal(instant, timeZone).slice(0, 10);

/**
 * Every local date a booking touches, on its own zone's clock. A booking that ends exactly at
 * midnight doesn't take the next day
 */
export function bookingDays(startsAt: Date, endsAt: Date, timeZone: string): string[] {
  const first = localDate(startsAt, timeZone);
  const last = localDate(new Date(Math.max(startsAt.getTime(), endsAt.getTime() - 1)), timeZone);
  const days = [first];
  while (days.at(-1)! < last && days.length <= MAX_BOOKING_DAYS + 1)
    days.push(addDays(days.at(-1)!, 1));
  return days;
}

// "2026-12"
export const monthOf = (date: string): string => date.slice(0, 7);

export function addMonths(month: string, months: number): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (m - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, m - 1, 15)));
}

/**
 * The month as weeks Monday to Sunday: each week seven dates, null for days outside the month
 */
export function monthWeeks(month: string): (string | null)[][] {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(year, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, n) => `${month}-${String(n + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

// The instants bounding a range of local dates, with a day's margin either side so a booking
// in any zone that touches them is included (callers then place it by its own days)
export function dateRangeBounds(from: string, to: string): { from: Date; to: Date } {
  return {
    from: new Date(Date.parse(`${from}T00:00:00Z`) - DAY),
    to: new Date(Date.parse(`${addDays(to, 1)}T00:00:00Z`) + DAY),
  };
}

export interface DayBooking {
  id: string;
  status: BookingStatus;
  startsAt: Date | string;
  endsAt: Date | string;
  timezone: string;
}

// Bookings by local date; cancelled ones are left out when `active`
export function bookingsByDay<B extends DayBooking>(
  bookings: B[],
  active = false,
): Map<string, B[]> {
  const byDay = new Map<string, B[]>();
  for (const booking of bookings) {
    if (active && booking.status === "CANCELLED") continue;
    for (const day of bookingDays(
      new Date(booking.startsAt),
      new Date(booking.endsAt),
      booking.timezone,
    )) {
      byDay.set(day, [...(byDay.get(day) ?? []), booking]);
    }
  }
  return byDay;
}

// Days with two or more bookings that aren't cancelled: a warning, never a block
export const clashingDays = (bookings: DayBooking[]): string[] =>
  [...bookingsByDay(bookings, true)]
    .filter(([, day]) => day.length > 1)
    .map(([date]) => date)
    .sort();

// "Dec 6, 2026 · 7:00 PM – 11:00 PM", or both ends dated when it runs past a day, on the
// booking's own clock
export function bookingWhen(booking: {
  startsAt: Date | string;
  endsAt: Date | string;
  timezone: string;
}): string {
  const start = new Date(booking.startsAt);
  const end = new Date(booking.endsAt);
  const zone = booking.timezone;
  const days = bookingDays(start, end, zone);
  return days.length === 1
    ? `${formatEventDateShort(start, zone)} · ${formatEventTime(start, zone)} – ${formatEventTime(end, zone)}`
    : `${formatEventDateShort(start, zone)}, ${formatEventTime(start, zone)} – ${formatEventDateShort(end, zone)}, ${formatEventTime(end, zone)}`;
}
