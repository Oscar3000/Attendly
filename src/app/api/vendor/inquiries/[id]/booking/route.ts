/**
 * Add an inquiry to the caller's calendar (T-811)
 * POST /api/vendor/inquiries/[id]/booking - an INQUIRY booking on the inquiry's date, once:
 *   201 { bookingId, created: true }, or 200 with the existing one. 400 without an event date
 */
import { NextResponse } from "next/server";
import { handleRoute, NotFoundError } from "@/server/http/errors";
import { vendorInquiryRepo } from "@/server/repositories/vendor-inquiry.repo";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { bookingFromInquiry } from "@/server/vendors/vendor-inquiries";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  const inquiry = await vendorInquiryRepo.find(profile.id, (await params).id);
  if (!inquiry) throw new NotFoundError("Inquiry not found");
  const result = await bookingFromInquiry(profile, inquiry);
  return NextResponse.json(result, { status: result.created ? 201 : 200 });
});
