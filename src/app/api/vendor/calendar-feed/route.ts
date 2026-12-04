/**
 * The caller's calendar feed link (T-816)
 * POST   /api/vendor/calendar-feed - Turns the feed on, or replaces its link (the old one stops
 *        working). 201 { url, webcalUrl, createdAt }; the link is only ever returned here
 * DELETE /api/vendor/calendar-feed - Turns the feed off. { on: false }
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { calendarFeedUrls } from "@/server/vendors/vendor-calendar-feed";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const now = new Date();
  const token = await vendorRepo.newCalendarToken(profile.id, now);
  return NextResponse.json(
    { ...calendarFeedUrls(token), createdAt: now.toISOString() },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});

export const DELETE = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  await vendorRepo.clearCalendarToken(profile.id);
  return NextResponse.json({ on: false });
});
