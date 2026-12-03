/**
 * The caller's vendor profile (T-804)
 * PUT /api/vendor/profile - every field of the profile editor; blank optional fields are cleared.
 * 409 { details: { requiresReview: true } } when the change would send a verified profile back
 * for review and the body lacks `acknowledgeReview: true`
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { updateVendorProfileSchema } from "@/server/validation/vendor.schemas";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { ownVendorProfile, updateVendorProfile } from "@/server/vendors/update-vendor-profile";

export const PUT = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const input = await parseBody(request, updateVendorProfileSchema);

  const updated = await updateVendorProfile(profile, input);
  return NextResponse.json({ vendor: ownVendorProfile(updated) }, { status: 200 });
});
