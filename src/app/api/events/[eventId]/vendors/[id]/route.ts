/**
 * One vendor on an event (owner only, T-812); another event's link is a 404
 * PATCH /api/events/[eventId]/vendors/[id] - { role }: blank clears it
 * DELETE /api/events/[eventId]/vendors/[id] - detach; the vendor's booking is cancelled and
 *   they're emailed
 */
import { NextResponse } from "next/server";
import { handleRoute, NotFoundError } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { requireEventOwner } from "@/server/events/require-event-owner";
import { detachVendor } from "@/server/events/event-vendors";
import { eventVendorRepo } from "@/server/repositories/event-vendor.repo";
import { vendorRoleSchema } from "@/server/validation/event-vendor.schemas";

interface RouteParams {
  params: Promise<{ eventId: string; id: string }>;
}

export const PATCH = handleRoute(async (request, { params }: RouteParams) => {
  const { eventId, id } = await params;
  const { event } = await requireEventOwner(eventId, request.headers);
  const { role } = await parseBody(request, vendorRoleSchema);
  const vendor = await eventVendorRepo.setRole(event.id, id, role);
  if (!vendor) throw new NotFoundError("Vendor not found on this event");
  return NextResponse.json({ vendor });
});

export const DELETE = handleRoute(async (request, { params }: RouteParams) => {
  const { eventId, id } = await params;
  const { user, event } = await requireEventOwner(eventId, request.headers);
  await detachVendor(user, event, id);
  return new NextResponse(null, { status: 204 });
});
