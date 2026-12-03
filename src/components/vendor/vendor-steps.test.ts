import { describe, expect, it } from "vitest";
import { $Enums } from "@prisma/client";
import { VENDOR_STATUS_LABELS, VENDOR_STEPS, vendorProgress } from "./vendor-steps";

describe("vendorProgress", () => {
  it("walks a profile through the steps in order", () => {
    const order = ["DRAFT", "PENDING_REVIEW", "VERIFIED", "PUBLISHED"] as const;
    expect(order.map((status) => vendorProgress(status).current)).toEqual([
      0,
      2,
      3,
      VENDOR_STEPS.length,
    ]);
  });

  it("moves a complete draft on to submitting", () => {
    expect(vendorProgress("DRAFT", true).current).toBe(1);
    expect(vendorProgress("DRAFT", false).current).toBe(0);
  });

  it("sends a rejected profile back to submitting, and flags it", () => {
    expect(vendorProgress("REJECTED")).toMatchObject({ current: 1, tone: "attention" });
  });

  it("flags a suspended profile", () => {
    expect(vendorProgress("SUSPENDED").tone).toBe("attention");
  });

  it("has a message for every status", () => {
    for (const status of Object.values($Enums.VendorStatus)) {
      expect(vendorProgress(status).message).not.toBe("");
      expect(VENDOR_STATUS_LABELS[status]).not.toBe("");
    }
  });
});
