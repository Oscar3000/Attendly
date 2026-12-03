/**
 * The caller's verification documents (T-806)
 * POST /api/vendor/documents - multipart form: `kind` (a document the country and business kind
 *   require, or OTHER) and `file` (PDF, JPEG, PNG or WebP, up to 5 MB). At most 6 at a time;
 *   only before verification. Returns { documents }, oldest first, without their bytes
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { addDocument } from "@/server/vendors/vendor-documents";

export const POST = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  await addDocument(profile, request);
  return NextResponse.json(
    { documents: await vendorDocumentRepo.list(profile.id) },
    { status: 201 },
  );
});
