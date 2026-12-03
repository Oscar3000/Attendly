/**
 * The vendor calendar's API shape (T-810): a booking as the calendar sees it, and the clash
 * warning that comes back with a save
 */
import "server-only";
import type { VendorBooking } from "@/server/repositories/vendor-booking.repo";

export function bookingJson(booking: VendorBooking) {
  return {
    id: booking.id,
    title: booking.title,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    timezone: booking.timezone,
    venueName: booking.venueName,
    status: booking.status,
    notes: booking.notes,
    // An Attendly event's booking (T-812)
    eventId: booking.eventId,
  };
}

// Other bookings the same day: titles only, to warn (never to refuse)
export const sameDayJson = (bookings: VendorBooking[]) =>
  bookings.map(({ id, title, status }) => ({ id, title, status }));
