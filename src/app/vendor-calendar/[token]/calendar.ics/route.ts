/**
 * A vendor's calendar feed (T-816), for Google, Apple or Outlook Calendar to subscribe to
 * GET /vendor-calendar/[token]/calendar.ics - Their CONFIRMED and TENTATIVE bookings. No
 *     sign-in: the token is the credential. 404 for a token that isn't (or is no longer) a
 *     feed's, and while the vendor's account is banned
 */
import { NextResponse } from "next/server";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { calendarFeedIcs } from "@/server/vendors/vendor-calendar-feed";

interface RouteParams {
  params: Promise<{ token: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { token } = await params;
  const profile = await vendorRepo.getByCalendarToken(token);
  if (!profile) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return new NextResponse(await calendarFeedIcs(profile), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="attendly-calendar.ics"',
      // The vendor's private bookings: never in a shared cache, and never indexed
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
