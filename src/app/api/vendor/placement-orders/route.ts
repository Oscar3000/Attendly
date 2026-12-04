/**
 * Order homepage placement months for the caller's business (T-814a), paid by bank transfer
 * POST /api/vendor/placement-orders - { category, months (1-6), startNextMonth? }
 * 201 { order }; 403 before verification; 409 when not on sale, the category isn't theirs or
 * another order is waiting for payment
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { placementOrderSchema } from "@/server/validation/placement-order.schemas";
import { orderResponse, placeOrder } from "@/server/vendors/placement-orders";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const input = await parseBody(request, placementOrderSchema);
  const order = await placeOrder(profile, input);
  return NextResponse.json({ order: orderResponse(order) }, { status: 201 });
});
