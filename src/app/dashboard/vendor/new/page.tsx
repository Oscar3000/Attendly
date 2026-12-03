import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current-user";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { NewVendorForm } from "./new-vendor-form";

export const metadata: Metadata = { title: "Become a vendor · Attendly" };

/**
 * Become a vendor (T-803): the first details of a business, which create a draft profile.
 * Signed-out visitors are sent to sign up first (src/middleware.ts); an account that already
 * has a profile goes to its dashboard
 */
export default async function NewVendorPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/signup?next=/dashboard/vendor/new");
  if (await vendorRepo.getByUserId(user.id)) redirect("/dashboard/vendor");

  return <NewVendorForm />;
}
