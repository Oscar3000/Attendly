import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  bookingDays,
  clashingDays,
  dateRangeBounds,
  monthLabel,
  monthWeeks,
} from "./vendor-bookings";

const LAGOS = "Africa/Lagos";

describe("bookingDays", () => {
  it("reads days on the booking's own clock", () => {
    // 23:30 UTC on Dec 5 is 00:30 on Dec 6 in Lagos
    expect(
      bookingDays(new Date("2026-12-05T23:30:00Z"), new Date("2026-12-06T02:00:00Z"), LAGOS),
    ).toEqual(["2026-12-06"]);
  });

  it("spans every day a booking touches, but not a day it ends at midnight of", () => {
    expect(
      bookingDays(new Date("2026-12-05T17:00:00Z"), new Date("2026-12-07T03:00:00Z"), LAGOS),
    ).toEqual(["2026-12-05", "2026-12-06", "2026-12-07"]);
    // Midnight Dec 7 in Lagos is 23:00 UTC on Dec 6
    expect(
      bookingDays(new Date("2026-12-05T23:00:00Z"), new Date("2026-12-06T23:00:00Z"), LAGOS),
    ).toEqual(["2026-12-06"]);
  });
});

describe("calendar helpers", () => {
  it("count days and months across ends of months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -13)).toBe("2025-12");
    expect(monthLabel("2026-12")).toBe("December 2026");
  });

  it("lays a month out Monday to Sunday", () => {
    // December 2026 starts on a Tuesday and has 31 days
    const weeks = monthWeeks("2026-12");
    expect(weeks[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    // February 2027 starts on a Monday: no leading blanks
    expect(monthWeeks("2027-02")[0]![0]).toBe("2027-02-01");
  });

  it("bounds a range of dates generously enough for any zone", () => {
    expect(dateRangeBounds("2026-12-01", "2026-12-31")).toEqual({
      from: new Date("2026-11-30T00:00:00Z"),
      to: new Date("2027-01-02T00:00:00Z"),
    });
  });
});

describe("clashingDays", () => {
  const booking = (id: string, start: string, end: string, status = "CONFIRMED" as const) => ({
    id,
    status,
    startsAt: new Date(start),
    endsAt: new Date(end),
    timezone: LAGOS,
  });

  it("finds days with two live bookings, ignoring cancelled ones", () => {
    expect(
      clashingDays([
        booking("a", "2026-12-05T09:00:00Z", "2026-12-05T12:00:00Z"),
        booking("b", "2026-12-05T15:00:00Z", "2026-12-05T20:00:00Z"),
        booking("c", "2026-12-06T09:00:00Z", "2026-12-06T12:00:00Z"),
        { ...booking("d", "2026-12-06T13:00:00Z", "2026-12-06T14:00:00Z"), status: "CANCELLED" },
      ]),
    ).toEqual(["2026-12-05"]);
  });
});
