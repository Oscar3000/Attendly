import { describe, expect, it } from "vitest";
import {
  formatRating,
  newAccountReviewIds,
  ratingLine,
  reviewEventTypeLabel,
  reviewerName,
} from "./vendor-reviews";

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

describe("newAccountReviewIds", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const at = (day: number) => new Date(Date.UTC(2026, 11, 1) + day * DAY);
  // A review on `day` by an account created `age` days before it
  const review = (id: string, day: number, age: number) => ({
    id,
    createdAt: at(day),
    authorCreatedAt: at(day - age),
  });

  it("flags three reviews from new accounts within a week", () => {
    const flagged = newAccountReviewIds([
      review("a", 0, 1),
      review("b", 3, 0),
      review("c", 6, 2),
      review("old", 4, 400),
    ]);
    expect([...flagged].sort()).toEqual(["a", "b", "c"]);
  });

  it("doesn't flag two, or three spread over more than a week, or older accounts", () => {
    expect(newAccountReviewIds([review("a", 0, 1), review("b", 1, 1)]).size).toBe(0);
    expect(
      newAccountReviewIds([review("a", 0, 1), review("b", 4, 1), review("c", 8, 1)]).size,
    ).toBe(0);
    expect(
      newAccountReviewIds([review("a", 0, 8), review("b", 1, 30), review("c", 2, 9)]).size,
    ).toBe(0);
  });

  it("flags every review in a longer run", () => {
    const run = [0, 2, 4, 6, 8, 10].map((day) => review(`r${day}`, day, 0));
    expect(newAccountReviewIds(run).size).toBe(6);
  });
});
