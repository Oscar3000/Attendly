import { describe, expect, it } from "vitest";
import { changeLabel } from "./metric-tile";

describe("changeLabel", () => {
  it("describes the change against the 30 days before", () => {
    expect(changeLabel(12, 10)).toBe("+20%");
    expect(changeLabel(9, 10)).toBe("−10%");
    expect(changeLabel(5, 5)).toBe("No change");
    expect(changeLabel(0, 0)).toBe("No change");
    expect(changeLabel(3, 0)).toBe("New");
    expect(changeLabel(1001, 1000)).toBe("Up <1%");
  });
});
