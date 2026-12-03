/**
 * One of the caller's verification documents (T-806); another vendor's is a 404
 * GET /api/vendor/documents/[id] - the file, private and sandboxed (documentResponse())
 * DELETE /api/vendor/documents/[id] - 409 while under review or once verified; returns
 *   { documents }
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { documentResponse, readDocument, removeDocument } from "@/server/vendors/vendor-documents";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  return documentResponse(await readDocument(profile.id, (await params).id));
});

export const DELETE = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  await removeDocument(profile, (await params).id);
  return NextResponse.json({ documents: await vendorDocumentRepo.list(profile.id) });
});
