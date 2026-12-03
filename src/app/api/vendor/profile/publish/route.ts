/**
 * Publish or unpublish the caller's vendor profile (T-804)
 * POST /api/vendor/profile/publish - VERIFIED -> PUBLISHED; 409 unless verified, 400 with
 *   { details: { gaps, missing } } when the profile lacks a description, a photo or a contact
 * DELETE /api/vendor/profile/publish - PUBLISHED -> VERIFIED (no new review to publish again)
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import {
  ownVendorProfile,
  publishVendor,
  unpublishVendor,
} from "@/server/vendors/update-vendor-profile";

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const updated = await publishVendor(profile);
  return NextResponse.json({ vendor: ownVendorProfile(updated) }, { status: 200 });
});

export const DELETE = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const updated = await unpublishVendor(profile);
  return NextResponse.json({ vendor: ownVendorProfile(updated) }, { status: 200 });
});
