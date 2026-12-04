/**
 * "Report this listing" (T-813): anyone can flag a listed vendor; the report is emailed to the
 * staff who resolve reports, with Reply-To the reporter when they gave an address. Nothing is
 * stored until T-707's queue. Held off by the honeypot and 5 reports an hour per IP (in memory,
 * like inquiries)
 */
import "server-only";
import { NotFoundError } from "@/server/http/errors";
import { createRequestLimiter } from "@/server/http/rate-limit";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import type { ReportInput } from "@/server/validation/vendor-inquiry.schemas";
import { HONEYPOT_FIELD } from "@/lib/vendor-inquiries";
import { reportReasonLabel } from "@/lib/vendor-reports";
import { listingReportEmail, sendVendorEmails } from "./vendor-emails";

export const reportLimiter = createRequestLimiter({
  name: "listing-report",
  max: 5,
  windowMs: 60 * 60 * 1000,
});

export async function reportListing(
  slug: string,
  input: ReportInput,
  ip: string,
): Promise<{ sent: true }> {
  await reportLimiter.consume(ip);
  if (input[HONEYPOT_FIELD]) return { sent: true };

  const profile = await vendorRepo.getBySlug(slug);
  if (!profile) throw new NotFoundError("Vendor not found");

  const recipients = await operatorUserRepo.staffEmailsWith({ report: ["resolve"] });
  if (recipients.length === 0)
    console.error(`[vendors] report about ${slug} has no staff to go to`);
  await sendVendorEmails(
    ...recipients.map((to) =>
      listingReportEmail(to, {
        vendorId: profile.id,
        slug: profile.slug,
        businessName: profile.businessName,
        reason: reportReasonLabel(input.reason),
        details: input.details,
        reporterEmail: input.email,
      }),
    ),
  );
  return { sent: true };
}
