/**
 * Answer a host who attached the caller to their event (T-812)
 * POST /api/vendor/bookings/[id]/respond - { accept }: accepting confirms the booking, declining
 *   cancels it; the host is emailed either way. 404 unless it's the caller's event booking
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { respondToEventBooking } from "@/server/events/event-vendors";
import { respondSchema } from "@/server/validation/event-vendor.schemas";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  const { accept } = await parseBody(request, respondSchema);
  await respondToEventBooking(profile, (await params).id, accept);
  return NextResponse.json({ accepted: accept });
});
