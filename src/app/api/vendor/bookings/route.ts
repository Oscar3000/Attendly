/**
 * The caller's vendor calendar (T-810)
 * GET /api/vendor/bookings?from=YYYY-MM-DD&to=YYYY-MM-DD - bookings touching those dates (at
 *   most 200 days), cancelled ones included
 * POST /api/vendor/bookings - { title, startsAt, endsAt (datetime-local on `timezone`), timezone,
 *   venueName?, status, notes? }. Returns { booking, sameDay }: other live bookings on the
 *   same days, a warning only
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { parseBody, parseQuery } from "@/server/http/validate";
import { eventVendorRepo } from "@/server/repositories/event-vendor.repo";
import { vendorBookingRepo } from "@/server/repositories/vendor-booking.repo";
import { bookingRangeSchema, bookingSchema } from "@/server/validation/vendor-booking.schemas";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { bookingJson, sameDayJson } from "@/server/vendors/vendor-bookings";
import { dateRangeBounds } from "@/lib/vendor-bookings";

export const GET = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const { from, to } = parseQuery(request, bookingRangeSchema);
  const bounds = dateRangeBounds(from, to);
  const bookings = await vendorBookingRepo.listBetween(profile.id, bounds.from, bounds.to);
  const links = await eventVendorRepo.linksForBookings(
    profile.id,
    bookings.filter(({ eventId }) => eventId).map(({ id }) => id),
  );
  return NextResponse.json({
    bookings: bookings.map((booking) => bookingJson(booking, links.get(booking.id) ?? null)),
  });
});

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const input = await parseBody(request, bookingSchema);
  const booking = await vendorBookingRepo.create(profile.id, input);
  const sameDay = await vendorBookingRepo.sameDay(profile.id, booking);
  return NextResponse.json(
    { booking: bookingJson(booking), sameDay: sameDayJson(sameDay) },
    { status: 201 },
  );
});
