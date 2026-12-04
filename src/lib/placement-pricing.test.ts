import { describe, expect, it } from "vitest";
import { monthRange } from "./placement-months";
import {
  describeMonths,
  formatMoney,
  monthsTouched,
  orderMonths,
  placementPrice,
  placementRange,
} from "./placement-pricing";

// 15 December 2026, noon in Lagos
const NOW = new Date("2026-12-15T11:00:00Z");

describe("placementPrice and formatMoney", () => {
  it("has a naira price and nothing for currencies not on sale", () => {
    expect(placementPrice("NGN")).toBeGreaterThan(0);
    expect(placementPrice("GHS")).toBeUndefined();
  });

  it("formats minor units, without decimals when whole", () => {
    expect(formatMoney(2_500_000, "NGN")).toBe("₦25,000");
    expect(formatMoney(2_500_050, "NGN")).toBe("₦25,000.50");
  });
});

describe("monthsTouched", () => {
  it("lists the months a placement covers, not the one it ends at midnight of", () => {
    const december = monthRange("2026-12");
    expect(monthsTouched(december.startsAt, december.endsAt)).toEqual(["2026-12"]);
    expect(monthsTouched(NOW, monthRange("2027-02").endsAt)).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });
});

describe("orderMonths", () => {
  it("starts this month, or next month when asked", () => {
    expect(orderMonths(NOW, 2, false, [])).toEqual(["2026-12", "2027-01"]);
    expect(orderMonths(NOW, 2, true, [])).toEqual(["2027-01", "2027-02"]);
  });

  it("stacks after months the vendor has, and fills gaps around them", () => {
    expect(orderMonths(NOW, 2, false, ["2026-12", "2027-01"])).toEqual(["2027-02", "2027-03"]);
    expect(orderMonths(NOW, 3, false, ["2027-01"])).toEqual(["2026-12", "2027-02", "2027-03"]);
  });

  it("crosses the year", () => {
    expect(orderMonths(NOW, 1, true, ["2027-01"])).toEqual(["2027-02"]);
  });
});

describe("placementRange", () => {
  it("runs the current month from now, later months whole", () => {
    expect(placementRange("2026-12", NOW)).toEqual({
      startsAt: NOW,
      endsAt: monthRange("2026-12").endsAt,
    });
    expect(placementRange("2027-01", NOW)).toEqual(monthRange("2027-01"));
  });
});

describe("describeMonths", () => {
  it("reads as a sentence", () => {
    expect(describeMonths(["2026-12"])).toBe("December 2026");
    expect(describeMonths(["2026-12", "2027-01"])).toBe("December 2026 and January 2027");
    expect(describeMonths(["2026-12", "2027-01", "2027-02"])).toBe(
      "December 2026 to February 2027",
    );
    expect(describeMonths(["2026-12", "2027-02", "2027-03"])).toBe(
      "December 2026, February 2027 and March 2027",
    );
  });
});
