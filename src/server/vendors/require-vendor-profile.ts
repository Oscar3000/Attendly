/**
 * The one place that resolves the caller's vendor profile (Phase 8): every /api/vendor/* route
 * and /dashboard/vendor/* page goes through it. Owning the profile is the permission
 *
 * Route handlers pass request.headers and get ApiErrors for handleRoute: 401 signed out, 404 with
 * no profile. Pages omit the headers: signed out -> /login, no profile -> /dashboard/vendor/new
 */
import "server-only";
import { redirect } from "next/navigation";
import { requireUser, getCurrentUser, type CurrentUser } from "@/server/auth/current-user";
import { NotFoundError } from "@/server/http/errors";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";

export async function requireVendorProfile(
  requestHeaders?: Headers,
): Promise<{ user: CurrentUser; profile: VendorProfile }> {
  if (requestHeaders === undefined) {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const profile = await vendorRepo.getByUserId(user.id);
    if (!profile) redirect("/dashboard/vendor/new");
    return { user, profile };
  }

  const user = await requireUser(requestHeaders);
  const profile = await vendorRepo.getByUserId(user.id);
  if (!profile) throw new NotFoundError("Vendor profile not found");
  return { user, profile };
}
