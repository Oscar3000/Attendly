/**
 * Become a vendor (T-803)
 * POST /api/vendor - any signed-in account without a vendor profile; creates a DRAFT one
 * Body: { businessName, businessKind, category, country, region, description, eventTypes,
 * acceptTerms: true }. 409 when the account already has a profile
 */
import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/current-user";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { createVendorSchema } from "@/server/validation/vendor.schemas";
import { createVendor } from "@/server/vendors/create-vendor";

export const POST = handleRoute(async (request) => {
  const user = await requireUser(request.headers);
  const input = await parseBody(request, createVendorSchema);

  const profile = await createVendor(user.id, input);
  return NextResponse.json(
    { vendor: { id: profile.id, slug: profile.slug, status: profile.status } },
    { status: 201 },
  );
});
