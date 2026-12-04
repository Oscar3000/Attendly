/**
 * An event's vendors (owner only, T-812)
 * GET /api/events/[eventId]/vendors - { vendors }: who's attached, their role and answer, and
 *   `review` ("open" or "done") once the host can review them for this event (T-817b)
 * POST /api/events/[eventId]/vendors - { slug, role? }: attach a vendor from the directory;
 *   they get a TENTATIVE booking and an email. 404 unless listed, 409 if already attached
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { requireEventOwner } from "@/server/events/require-event-owner";
import { attachVendor } from "@/server/events/event-vendors";
import { eventVendorRepo } from "@/server/repositories/event-vendor.repo";
import { attachVendorSchema } from "@/server/validation/event-vendor.schemas";

interface RouteParams {
  params: Promise<{ eventId: string }>;
}

export const GET = handleRoute(async (request, { params }: RouteParams) => {
  const { user, event } = await requireEventOwner((await params).eventId, request.headers);
  const [vendors, reviews] = await Promise.all([
    eventVendorRepo.listForEvent(event.id),
    eventVendorRepo.reviewStates(event.id, user.id),
  ]);
  return NextResponse.json({
    vendors: vendors.map((link) => ({ ...link, review: reviews.get(link.id) ?? null })),
  });
});

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const { user, event } = await requireEventOwner((await params).eventId, request.headers);
  const input = await parseBody(request, attachVendorSchema);
  const vendor = await attachVendor(user, event, input);
  return NextResponse.json({ vendor }, { status: 201 });
});
