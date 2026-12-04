/**
 * The vendor's calendar feed (T-816): their CONFIRMED and TENTATIVE bookings as an iCalendar
 * file that Google, Apple or Outlook Calendar subscribe to and refetch. The link's token is the
 * credential, like a door helper's link: only its hash is stored, it's shown once, and making a
 * new one stops the old one
 */
import "server-only";
import { toIcsCalendar } from "@/lib/ics";
import { absoluteUrl } from "@/lib/utils";
import { vendorBookingRepo, type VendorBooking } from "@/server/repositories/vendor-booking.repo";
import type { VendorProfile } from "@/server/repositories/vendor.repo";

const DAY = 24 * 60 * 60 * 1000;
// Bookings that ended this long ago drop out of the feed, and the feed stops at this many
export const FEED_PAST_DAYS = 90;
export const FEED_LIMIT = 1000;
// How often calendars are asked to refetch (they may wait longer: Google takes hours)
const REFRESH = "PT1H";

export const calendarFeedPath = (token: string) => `/vendor-calendar/${token}/calendar.ics`;

// The https link to paste into a calendar app, and the webcal: one that opens the app directly
export function calendarFeedUrls(token: string): { url: string; webcalUrl: string } {
  const url = absoluteUrl(calendarFeedPath(token));
  return { url, webcalUrl: url.replace(/^https?:/, "webcal:") };
}

function toEntry(booking: VendorBooking, calendarUrl: string) {
  const tentative = booking.status === "TENTATIVE";
  const description = [
    tentative ? "Tentative: not confirmed yet." : undefined,
    booking.eventId ? "From an Attendly event." : undefined,
    booking.notes ?? undefined,
    `In your Attendly calendar: ${calendarUrl}`,
  ].filter(Boolean);
  return {
    uid: `${booking.id}@attendly`,
    title: tentative ? `${booking.title} (tentative)` : booking.title,
    start: booking.startsAt,
    end: booking.endsAt,
    location: booking.venueName ?? undefined,
    description: description.join("\n\n"),
    url: calendarUrl,
    status: tentative ? ("TENTATIVE" as const) : ("CONFIRMED" as const),
    lastModified: booking.updatedAt,
  };
}

export async function calendarFeedIcs(profile: VendorProfile, now = new Date()): Promise<string> {
  const bookings = await vendorBookingRepo.listForFeed(
    profile.id,
    new Date(now.getTime() - FEED_PAST_DAYS * DAY),
    FEED_LIMIT,
  );
  const calendarUrl = absoluteUrl("/dashboard/vendor/calendar");
  return toIcsCalendar(
    bookings.map((booking) => toEntry(booking, calendarUrl)),
    {
      prodId: "-//Attendly//Vendor calendar//EN",
      name: `${profile.businessName} · Attendly`,
      refresh: REFRESH,
    },
    now,
  );
}
