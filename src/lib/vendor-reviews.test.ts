import { describe, expect, it } from "vitest";
import { formatRating, ratingLine, reviewEventTypeLabel, reviewerName } from "./vendor-reviews";

describe("ratingLine", () => {
  it("reads like the directory card's line, calling out verified bookings", () => {
    expect(ratingLine({ average: 4.5833, count: 23, verified: 9 })).toBe(
      "4.6 · 23 reviews · 9 verified Attendly bookings",
    );
    expect(ratingLine({ average: 5, count: 1, verified: 1 })).toBe(
      "5.0 · 1 review · 1 verified Attendly booking",
    );
    expect(ratingLine({ average: 3, count: 2, verified: 0 })).toBe("3.0 · 2 reviews");
  });

  it("formats an average to one decimal", () => {
    expect(formatRating(4.25)).toBe("4.3");
  });
});

describe("reviewerName", () => {
  it.each([
    ["Ngozi Adeyemi", "Ngozi A."],
    ["  ada  lovelace  byron ", "ada B."],
    ["Tola", "Tola"],
    ["", "Someone"],
  ])("shows %j as %j", (name, shown) => {
    expect(reviewerName(name)).toBe(shown);
  });
});

describe("reviewEventTypeLabel", () => {
  it("names an event type, and anything unknown as an event", () => {
    expect(reviewEventTypeLabel("CORPORATE")).toBe("Corporate event");
    expect(reviewEventTypeLabel("PICNIC")).toBe("Event");
  });
});
