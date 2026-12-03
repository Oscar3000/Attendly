/**
 * The operators' side of verification (T-806): approving or rejecting a profile under review,
 * audited (vendorDocumentRepo.decide()) and emailed to the vendor. An operator never decides on
 * their own business: another operator must
 */
import "server-only";
import { prisma } from "@/server/db/client";
import type { Operator } from "@/server/auth/require-operator";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { rejectedEmail, sendVendorEmails, verifiedEmail } from "./vendor-emails";

export const REJECTION_REASON_MAX = 500;

export type ReviewOutcome = { ok: true } | { ok: false; error: "missing" | "own" | "decided" };

export async function reviewVendor(
  operator: Operator,
  vendorId: string,
  decision: { approve: true } | { approve: false; reason: string },
  now = new Date(),
): Promise<ReviewOutcome> {
  const profile = await vendorRepo.findById(vendorId);
  if (!profile) return { ok: false, error: "missing" };
  if (profile.userId === operator.user.id) return { ok: false, error: "own" };

  const decided = await vendorDocumentRepo.decide(operator, vendorId, decision, now);
  // Someone else decided first, or the vendor changed it meanwhile
  if (!decided) return { ok: false, error: "decided" };

  const owner = await prisma.user.findUnique({
    where: { id: profile.userId },
    select: { email: true },
  });
  if (owner) {
    await sendVendorEmails(
      decision.approve
        ? verifiedEmail(owner.email, decided.profile.businessName)
        : rejectedEmail(owner.email, decided.profile.businessName, decision.reason),
    );
  }
  return { ok: true };
}
