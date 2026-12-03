/**
 * Placement months (T-809): a placement covers one calendar month, from midnight on the 1st to
 * midnight on the 1st of the next, on Lagos time (Attendly's launch market). Months are keyed
 * "2026-12". When placements are sold in other countries' time zones (T-814), this moves to
 * the country table
 */
import { utcToZonedLocal, zonedTimeToUtc } from "./timezones";

export const PLACEMENT_TIME_ZONE = "Africa/Lagos";
// How far ahead an operator can grant a month
export const PLACEMENT_MONTHS_AHEAD = 12;

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const isMonthKey = (value: string): boolean => MONTH_KEY.test(value);

// The month `now` falls in, on placement time
export const monthKeyOf = (now: Date): string =>
  utcToZonedLocal(now, PLACEMENT_TIME_ZONE).slice(0, 7);

export function addMonths(key: string, months: number): string {
  const [year, month] = key.split("-").map(Number) as [number, number];
  const index = year * 12 + (month - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// The month's start and end (exclusive), as instants
export function monthRange(key: string): { startsAt: Date; endsAt: Date } {
  if (!isMonthKey(key)) throw new Error(`Expected YYYY-MM, got "${key}"`);
  return {
    startsAt: zonedTimeToUtc(`${key}-01T00:00`, PLACEMENT_TIME_ZONE),
    endsAt: zonedTimeToUtc(`${addMonths(key, 1)}-01T00:00`, PLACEMENT_TIME_ZONE),
  };
}

// "December 2026"
export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number) as [number, number];
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

// The months an operator can grant now: this one and the next PLACEMENT_MONTHS_AHEAD - 1
export const grantableMonths = (now: Date): string[] =>
  Array.from({ length: PLACEMENT_MONTHS_AHEAD }, (_, n) => addMonths(monthKeyOf(now), n));
