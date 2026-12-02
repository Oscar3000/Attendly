import { describe, expect, it } from "vitest";
import { safeNextPath } from "./utils";

describe("safeNextPath", () => {
  it("keeps a path on this site", () => {
    expect(safeNextPath("/staff-invite/abc")).toBe("/staff-invite/abc");
    expect(safeNextPath("/dashboard/events?x=1")).toBe("/dashboard/events?x=1");
  });

  it("falls back to the dashboard for anything else", () => {
    for (const next of [
      undefined,
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "dashboard",
    ]) {
      expect(safeNextPath(next)).toBe("/dashboard");
    }
  });
});
