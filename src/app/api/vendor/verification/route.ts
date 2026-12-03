/**
 * Submit the caller's business for verification (T-806)
 * POST /api/vendor/verification - DRAFT or REJECTED -> PENDING_REVIEW and the verifiers are
 *   emailed. 400 { details: { missing } } without every required document (and a registered
 *   business's number); 409 when already under review or verified
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { submitForReview } from "@/server/vendors/vendor-documents";
import { ownVendorProfile } from "@/server/vendors/update-vendor-profile";

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const submitted = await submitForReview(profile);
  return NextResponse.json({ vendor: ownVendorProfile(submitted) });
});
