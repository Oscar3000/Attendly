import { describe, expect, it } from "vitest";
import {
  addMonths,
  grantableMonths,
  isMonthKey,
  monthKeyOf,
  monthLabel,
  monthRange,
} from "./placement-months";

describe("placement months", () => {
  it("run from midnight on the 1st to the next 1st, on Lagos time (UTC+1)", () => {
    expect(monthRange("2026-12")).toEqual({
      startsAt: new Date("2026-11-30T23:00:00Z"),
      endsAt: new Date("2026-12-31T23:00:00Z"),
    });
  });

  it("put an instant in its Lagos month", () => {
    // 23:30 UTC on Nov 30 is already December in Lagos
    expect(monthKeyOf(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12");
    expect(monthKeyOf(new Date("2026-11-30T22:30:00Z"))).toBe("2026-11");
  });

  it("count months across years, and name them", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-05", 19)).toBe("2027-12");
    expect(monthLabel("2027-01")).toBe("January 2027");
    expect(grantableMonths(new Date("2026-12-15T12:00:00Z"))).toHaveLength(12);
    expect(grantableMonths(new Date("2026-12-15T12:00:00Z")).at(-1)).toBe("2027-11");
  });

  it("only accept YYYY-MM", () => {
    expect(isMonthKey("2026-12")).toBe(true);
    for (const value of ["2026-13", "2026-1", "26-12", "2026-12-01", ""]) {
      expect(isMonthKey(value)).toBe(false);
    }
    expect(() => monthRange("2026-13")).toThrow();
  });
});
