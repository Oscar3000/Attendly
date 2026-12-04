import { describe, expect, it } from "vitest";
import { daysBetween, isLikelyBot, isPrefetch, statsDayOf, totalsOf } from "./vendor-stats";

describe("statsDayOf", () => {
  it("is the date on Lagos time", () => {
    expect(statsDayOf(new Date("2026-12-06T22:59:00Z"))).toBe("2026-12-06");
    expect(statsDayOf(new Date("2026-12-06T23:00:00Z"))).toBe("2026-12-07");
  });
});

describe("daysBetween", () => {
  it("lists every day, both ends included, across a month end", () => {
    expect(daysBetween("2026-11-29", "2026-12-02")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
    expect(daysBetween("2026-12-02", "2026-12-01")).toEqual([]);
  });
});

describe("totalsOf", () => {
  it("adds each number up", () => {
    const day = { profileViews: 1, homepageImpressions: 2, directoryImpressions: 3, inquiries: 4 };
    expect(
      totalsOf([
        { day: "2026-12-01", ...day },
        { day: "2026-12-02", ...day },
      ]),
    ).toEqual({
      profileViews: 2,
      homepageImpressions: 4,
      directoryImpressions: 6,
      inquiries: 8,
    });
  });
});

describe("isLikelyBot", () => {
  it.each([
    undefined,
    "",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "facebookexternalhit/1.1",
    "WhatsApp/2.23.20.0",
    "Mozilla/5.0 HeadlessChrome/120.0",
    "curl/8.4.0",
  ])("counts %j as a bot", (userAgent) => {
    expect(isLikelyBot(userAgent)).toBe(true);
  });

  it.each([
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  ])("counts a browser as a person", (userAgent) => {
    expect(isLikelyBot(userAgent)).toBe(false);
  });
});

describe("isPrefetch", () => {
  it("spots router and browser prefetches", () => {
    expect(isPrefetch(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetch(new Headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetch(new Headers({ purpose: "prefetch" }))).toBe(true);
    expect(isPrefetch(new Headers())).toBe(false);
  });
});
