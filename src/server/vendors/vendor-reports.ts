/**
 * "Report this listing" (T-813) and "Report this review" (T-817d): anyone can flag a listed
 * vendor or one of its visible reviews. The report is stored for the operator queue (T-707),
 * and the staff who resolve reports get an email linking to it, with Reply-To the reporter
 * when they gave an address. Held off by the honeypot and 5 reports an hour per IP (in memory,
 * like inquiries)
 */
import "server-only";
import { NotFoundError } from "@/server/http/errors";
import { createRequestLimiter } from "@/server/http/rate-limit";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { reportRepo } from "@/server/repositories/report.repo";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { vendorReviewRepo } from "@/server/repositories/vendor-review.repo";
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
  // The reporter's account, when they were signed in
  reporterUserId: string | null = null,
): Promise<{ sent: true }> {
  await reportLimiter.consume(ip);
  if (input[HONEYPOT_FIELD]) return { sent: true };

  const profile = await vendorRepo.getBySlug(slug);
  if (!profile) throw new NotFoundError("Vendor not found");
  // A review: one the public sees on this vendor's page
  const review = input.reviewId
    ? await vendorReviewRepo.findVisible(profile.id, input.reviewId)
    : undefined;
  if (input.reviewId && !review) throw new NotFoundError("Review not found");

  const report = await reportRepo.create({
    target: review ? { type: "REVIEW", id: review.id } : { type: "VENDOR", id: profile.id },
    reason: input.reason,
    details: input.details,
    reporterEmail: input.email,
    reporterUserId,
  });

  const recipients = await operatorUserRepo.staffEmailsWith({ report: ["resolve"] });
  if (recipients.length === 0)
    console.error(`[vendors] report about ${slug} has no staff to go to`);
  await sendVendorEmails(
    ...recipients.map((to) =>
      listingReportEmail(to, {
        reportId: report.id,
        slug: profile.slug,
        businessName: profile.businessName,
        reason: reportReasonLabel(input.reason),
        details: input.details,
        reporterEmail: input.email,
        review: review ? { authorName: review.authorName } : null,
      }),
    ),
  );
  return { sent: true };
}
