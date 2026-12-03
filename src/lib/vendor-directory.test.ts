import { describe, expect, it } from "vitest";
import { directoryHref, hasFilters, parseDirectoryQuery } from "./vendor-directory";

describe("parseDirectoryQuery", () => {
  it("reads the filters from the URL", () => {
    expect(
      parseDirectoryQuery(
        new URLSearchParams("category=dj-music&eventType=Wedding&region=ng-la&q=+amapiano+&page=3"),
      ),
    ).toEqual({
      category: "DJ_MUSIC",
      eventType: "WEDDING",
      country: "NG",
      region: "NG-LA",
      q: "amapiano",
      page: 3,
    });
  });

  it("drops what isn't ours instead of failing", () => {
    expect(
      parseDirectoryQuery({
        category: "DJ_MUSIC",
        eventType: "funeral",
        country: "GH",
        region: "Lagos",
        page: "-2",
      }),
    ).toEqual({ page: 1 });
    // A region of another country than the one asked for
    expect(parseDirectoryQuery({ country: "NG", region: "GH-AA" })).toEqual({
      country: "NG",
      page: 1,
    });
    expect(parseDirectoryQuery({ q: "x".repeat(200) }).q).toHaveLength(80);
    expect(parseDirectoryQuery({ page: ["2", "5"] }).page).toBe(2);
  });
});

describe("directoryHref", () => {
  it("round-trips a query, leaving out page 1 and the region's country", () => {
    const query = parseDirectoryQuery({
      category: "catering",
      region: "NG-FC",
      q: "small chops",
      page: "2",
    });
    const href = directoryHref(query);
    expect(href).toBe("/vendors?category=catering&region=NG-FC&q=small+chops&page=2");
    expect(parseDirectoryQuery(new URL(href, "http://x").searchParams)).toEqual(query);
    expect(directoryHref({ page: 1 })).toBe("/vendors");
  });

  it("knows a filtered query from the whole directory", () => {
    expect(hasFilters({ page: 2 })).toBe(false);
    expect(hasFilters({ page: 1, region: "NG-LA" })).toBe(true);
  });
});
