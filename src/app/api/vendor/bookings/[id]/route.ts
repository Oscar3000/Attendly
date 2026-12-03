/**
 * One booking in the caller's calendar (T-810); another vendor's is a 404
 * PUT /api/vendor/bookings/[id] - every field, as POST /api/vendor/bookings; cancelling is a
 *   status. Returns { booking, sameDay }
 * DELETE /api/vendor/bookings/[id] - removes it from the calendar
 */
import { NextResponse } from "next/server";
import { handleRoute, NotFoundError } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { vendorBookingRepo } from "@/server/repositories/vendor-booking.repo";
import { bookingSchema } from "@/server/validation/vendor-booking.schemas";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { bookingJson, sameDayJson } from "@/server/vendors/vendor-bookings";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const PUT = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  const input = await parseBody(request, bookingSchema);
  const booking = await vendorBookingRepo.update(profile.id, (await params).id, input);
  if (!booking) throw new NotFoundError("Booking not found");
  const sameDay = await vendorBookingRepo.sameDay(profile.id, booking);
  return NextResponse.json({ booking: bookingJson(booking), sameDay: sameDayJson(sameDay) });
});

export const DELETE = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  if (!(await vendorBookingRepo.remove(profile.id, (await params).id))) {
    throw new NotFoundError("Booking not found");
  }
  return new NextResponse(null, { status: 204 });
});
