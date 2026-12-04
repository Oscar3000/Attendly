import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { vendorRepo } from "./vendor.repo";
import { vendorStatsRepo } from "./vendor-stats.repo";

let vendors = 0;
async function aVendor() {
  vendors += 1;
  const user = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Vendor", email: `vendor${vendors}@example.com` },
  });
  return vendorRepo.create(user.id, {
    slug: `vendor-${vendors}`,
    businessName: `Vendor ${vendors}`,
    businessKind: "SOLE_TRADER",
    category: "CATERING",
    country: "NG",
    region: "NG-LA",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
}

// 10:00 on 6 December in Lagos
const NOW = new Date("2026-12-06T09:00:00Z");

describe("vendorStatsRepo", () => {
  it("adds one per vendor per call to today's row, each metric on its own", async () => {
    const [a, b] = [await aVendor(), await aVendor()];

    await vendorStatsRepo.record("directoryImpressions", [a.id, b.id, a.id], NOW);
    await vendorStatsRepo.record("directoryImpressions", [a.id], NOW);
    await vendorStatsRepo.record("profileViews", [b.id], NOW);

    const [dayA] = await vendorStatsRepo.daily(a.id, "2026-12-06", "2026-12-06");
    const [dayB] = await vendorStatsRepo.daily(b.id, "2026-12-06", "2026-12-06");
    expect(dayA).toMatchObject({ directoryImpressions: 2, profileViews: 0 });
    expect(dayB).toMatchObject({ directoryImpressions: 1, profileViews: 1 });
  });

  it("starts a new row on the next Lagos day, at midnight there", async () => {
    const vendor = await aVendor();

    await vendorStatsRepo.record(
      "homepageImpressions",
      [vendor.id],
      new Date("2026-12-06T22:59:00Z"),
    );
    await vendorStatsRepo.record(
      "homepageImpressions",
      [vendor.id],
      new Date("2026-12-06T23:00:00Z"),
    );

    const days = await vendorStatsRepo.daily(vendor.id, "2026-12-05", "2026-12-07");
    expect(days.map(({ day, homepageImpressions }) => [day, homepageImpressions])).toEqual([
      ["2026-12-05", 0],
      ["2026-12-06", 1],
      ["2026-12-07", 1],
    ]);
  });

  it("skips a vendor that no longer exists rather than failing the others", async () => {
    const vendor = await aVendor();

    await vendorStatsRepo.record("homepageImpressions", ["gone", vendor.id], NOW);

    expect(await prisma.vendorStatsDaily.count()).toBe(1);
  });

  it("reads inquiries by the Lagos day they were sent, only the vendor's own", async () => {
    const [vendor, other] = [await aVendor(), await aVendor()];
    const inquiry = (vendorId: string, createdAt: string) =>
      prisma.vendorInquiry.create({
        data: {
          vendorId,
          name: "Host",
          email: "host@example.com",
          message: "Hi",
          createdAt: new Date(createdAt),
        },
      });
    await inquiry(vendor.id, "2026-12-05T23:30:00Z"); // 6 December in Lagos
    await inquiry(vendor.id, "2026-12-06T12:00:00Z");
    await inquiry(vendor.id, "2026-12-07T08:00:00Z");
    await inquiry(other.id, "2026-12-06T12:00:00Z");

    const days = await vendorStatsRepo.daily(vendor.id, "2026-12-05", "2026-12-06");
    expect(days.map(({ day, inquiries }) => [day, inquiries])).toEqual([
      ["2026-12-05", 0],
      ["2026-12-06", 2],
    ]);
  });
});
