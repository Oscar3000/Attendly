/**
 * Whether the caller's public page shows their taken days (T-810)
 * PUT /api/vendor/availability - { show: boolean }; off by default. Returns { show }
 */
import { NextResponse } from "next/server";
import { handleRoute, NotFoundError } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { availabilitySchema } from "@/server/validation/vendor-booking.schemas";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";

export const PUT = handleRoute(async (request) => {
  const { profile } = await requireVendorProfile(request.headers);
  const { show } = await parseBody(request, availabilitySchema);
  const updated = await vendorRepo.update(profile.id, { showAvailability: show });
  if (!updated) throw new NotFoundError("Vendor profile not found");
  return NextResponse.json({ show: updated.showAvailability });
});
