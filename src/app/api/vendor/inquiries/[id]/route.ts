/**
 * One inquiry to the caller's business (T-811); another vendor's is a 404
 * PATCH /api/vendor/inquiries/[id] - { status: NEW | REPLIED | ARCHIVED }
 */
import { NextResponse } from "next/server";
import { handleRoute, NotFoundError } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { vendorInquiryRepo } from "@/server/repositories/vendor-inquiry.repo";
import { inquiryStatusSchema } from "@/server/validation/vendor-inquiry.schemas";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const PATCH = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  const { status } = await parseBody(request, inquiryStatusSchema);
  const inquiry = await vendorInquiryRepo.setStatus(profile.id, (await params).id, status);
  if (!inquiry) throw new NotFoundError("Inquiry not found");
  return NextResponse.json({ inquiry: { id: inquiry.id, status: inquiry.status } });
});
