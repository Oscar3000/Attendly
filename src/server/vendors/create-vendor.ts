/**
 * Register a vendor (T-803): a DRAFT profile with a slug generated from the business name, the
 * way events get theirs ("Mama T's Kitchen" -> mama-t-s-kitchen; a taken slug gets -2, -3, ...)
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { LEGAL } from "@/lib/legal";
import { isReservedSlug } from "@/lib/reserved-slugs";
import { slugify } from "@/lib/slug";
import { ConflictError } from "@/server/http/errors";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import type { CreateVendorInput } from "@/server/validation/vendor.schemas";

const NUMBERED_ATTEMPTS = 20;

// Which unique index a P2002 hit: "slug" (try another) or "userId" (already a vendor)
const uniqueTarget = (error: unknown): string | undefined =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
    ? JSON.stringify(error.meta?.target ?? "")
    : undefined;

export const ALREADY_A_VENDOR = "You already have a vendor profile";

// Retrying on the unique index (instead of checking first) is safe when two vendors register
// the same name at the same moment. A second profile for the account is a 409
export async function createVendor(
  userId: string,
  input: CreateVendorInput,
  now = new Date(),
): Promise<VendorProfile> {
  // Named one by one, so nothing else in a request body can reach the row
  const fields = {
    businessName: input.businessName,
    businessKind: input.businessKind,
    category: input.category,
    country: input.country,
    region: input.region,
    description: input.description,
    eventTypes: input.eventTypes,
    termsVersion: LEGAL.termsVersion,
    termsAcceptedAt: now,
  };

  // The profile, or undefined when the slug is taken
  const attempt = async (slug: string) => {
    try {
      return await vendorRepo.create(userId, { ...fields, slug });
    } catch (error) {
      const target = uniqueTarget(error);
      if (target?.includes("userId")) throw new ConflictError(ALREADY_A_VENDOR);
      if (target?.includes("slug")) return undefined;
      throw error;
    }
  };

  const base = slugify(input.businessName, "vendor");
  // A reserved word ("Vendors") starts at -2, like a taken slug
  for (let n = isReservedSlug(base) ? 2 : 1; n <= NUMBERED_ATTEMPTS; n++) {
    const profile = await attempt(n === 1 ? base : `${base}-${n}`);
    if (profile) return profile;
  }
  // Very common name: fall back to a random suffix
  const profile = await attempt(`${base}-${crypto.randomUUID().slice(0, 8)}`);
  if (!profile) throw new Error(`No free slug for ${base}`);
  return profile;
}
