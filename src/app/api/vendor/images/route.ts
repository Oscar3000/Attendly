/**
 * The caller's vendor gallery (T-805). Every response is { images: [{ id, url }] }, cover first
 * POST /api/vendor/images - multipart form with a `file` field (JPEG, PNG or WebP, up to 5 MB),
 *   added last; 400 on the `file` field when the gallery has 12 photos or is full
 * PATCH /api/vendor/images - { ids }: every photo's id in the new order; 409 if the list
 *   isn't exactly the gallery's photos
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { addGalleryPhoto, listGallery, reorderGallery } from "@/server/vendors/vendor-gallery";

const reorderSchema = z.object({ ids: z.array(z.string().min(1)).max(100) });

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  await addGalleryPhoto(profile.id, request);
  return NextResponse.json({ images: await listGallery(profile.id) }, { status: 201 });
});

export const PATCH = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const { ids } = await parseBody(request, reorderSchema);
  await reorderGallery(profile.id, ids);
  return NextResponse.json({ images: await listGallery(profile.id) }, { status: 200 });
});
