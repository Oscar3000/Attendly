/**
 * One photo in the caller's vendor gallery (T-805)
 * DELETE /api/vendor/images/[id] - 404 for another vendor's photo; 409 for the last photo of a
 *   published profile. Returns { images } like /api/vendor/images
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { listGallery, removeGalleryPhoto } from "@/server/vendors/vendor-gallery";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const DELETE = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  await removeGalleryPhoto(profile.id, (await params).id);
  return NextResponse.json({ images: await listGallery(profile.id) }, { status: 200 });
});
