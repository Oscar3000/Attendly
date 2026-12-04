/**
 * One of the caller's placement orders (T-814a); another vendor's is a 404
 * DELETE /api/vendor/placement-orders/[id] - cancel it before paying. 409 once paid or cancelled
 */
import { NextResponse } from "next/server";
import { ConflictError, handleRoute, NotFoundError } from "@/server/http/errors";
import { placementOrderRepo } from "@/server/repositories/placement-order.repo";
import { orderResponse } from "@/server/vendors/placement-orders";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const DELETE = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  const result = await placementOrderRepo.cancelOwn(profile.id, (await params).id);
  if (!result.ok) {
    if (result.reason === "missing") throw new NotFoundError("Order not found");
    throw new ConflictError("This order is already paid or cancelled.");
  }
  return NextResponse.json({ order: orderResponse(result.order) });
});
