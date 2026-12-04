"use client";

import { useId, useState } from "react";
import { HONEYPOT_FIELD } from "@/lib/vendor-inquiries";
import { REPORT_DETAILS_MAX, REPORT_REASONS, REVIEW_REPORT_REASONS } from "@/lib/vendor-reports";
import { fieldErrorsFrom, selectClass } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { useReportVendorListingMutation } from "@/store/vendorApi";

type Field = "reason" | "details" | "email";

/**
 * "Report this listing" (T-813), folded away at the foot of a vendor's page, and "Report this
 * review" (T-817d) under each review, with `review`. Attendly's staff get the report by email;
 * the vendor and the review's author aren't told who sent it
 */
export function ReportListing({
  slug,
  businessName,
  review,
}: {
  slug: string;
  businessName: string;
  // A review to report instead of the listing: its id and its author's shown name
  review?: { id: string; authorName: string };
}) {
  const prefix = `report-${useId().replace(/:/g, "")}`;
  const reasons = review ? REVIEW_REPORT_REASONS : REPORT_REASONS;
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [report, { isLoading }] = useReportVendorListingMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(undefined);
    try {
      await report({
        slug,
        report: {
          reason,
          details,
          email,
          ...(review ? { reviewId: review.id } : {}),
          [HONEYPOT_FIELD]: honeypot,
        },
      }).unwrap();
      setSent(true);
    } catch (error) {
      const fieldErrors = fieldErrorsFrom<Field>(error);
      if (fieldErrors) setErrors(fieldErrors);
      else if ((error as { status?: number }).status === 429) {
        setFormError("You've sent several reports. Please try again later.");
      } else setFormError("Couldn't send the report. Please try again.");
    }
  };

  const describedBy = (field: Field) => (errors[field] ? `${prefix}-${field}-error` : undefined);

  return (
    <details
      className={
        review ? "mt-2" : "mt-10 rounded-[22px] border-[1.5px] border-line bg-card px-6 py-4"
      }
    >
      <summary
        className={
          review
            ? "inline-flex min-h-11 cursor-pointer items-center text-sm text-slate underline"
            : "inline-flex min-h-11 cursor-pointer items-center font-semibold"
        }
      >
        {review ? "Report this review" : "Report this listing"}
      </summary>
      {sent ? (
        <p role="status" className="mt-2 mb-2">
          Thanks. Attendly&apos;s team will look into{" "}
          {review ? `${review.authorName}'s review` : businessName}
          {email ? ` and may write to you at ${email}` : ""}.
        </p>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="mt-3 mb-2 flex max-w-[560px] flex-col gap-3.5"
        >
          <p className="text-[15px] text-slate">
            {review
              ? `Tell us what's wrong with ${review.authorName}'s review. We check every report; nobody is told who sent it.`
              : `Tell us if something about ${businessName} looks wrong. We check every report; the vendor isn't told who sent it.`}
          </p>
          <div>
            <label htmlFor={`${prefix}-reason`} className="mb-1.5 block text-[15px] font-semibold">
              What&apos;s wrong?
            </label>
            <select
              id={`${prefix}-reason`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={describedBy("reason")}
              className={selectClass}
            >
              <option value="">Choose</option>
              {reasons.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {errors.reason && (
              <p id={`${prefix}-reason-error`} className="mt-1 text-sm text-danger">
                {errors.reason}
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`${prefix}-details`} className="mb-1.5 block text-[15px] font-semibold">
              Details
            </label>
            <textarea
              id={`${prefix}-details`}
              rows={3}
              maxLength={REPORT_DETAILS_MAX}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              aria-invalid={errors.details ? true : undefined}
              aria-describedby={describedBy("details")}
              className="w-full resize-y rounded-[14px] border-[1.5px] border-line bg-card px-4 py-3"
            />
            {errors.details && (
              <p id={`${prefix}-details-error`} className="mt-1 text-sm text-danger">
                {errors.details}
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`${prefix}-email`} className="mb-1.5 block text-[15px] font-semibold">
              Your email{" "}
              <span className="font-normal text-slate">(optional, if we may follow up)</span>
            </label>
            <input
              id={`${prefix}-email`}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={describedBy("email")}
              className="h-13 w-full rounded-[14px] border-[1.5px] border-line bg-card px-4"
            />
            {errors.email && (
              <p id={`${prefix}-email-error`} className="mt-1 text-sm text-danger">
                {errors.email}
              </p>
            )}
          </div>
          {/* For bots only: hidden from people and screen readers, never focused */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Leave this empty
              <input
                name={HONEYPOT_FIELD}
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </label>
          </div>
          {formError && (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          )}
          <div>
            <Button type="submit" variant="outline" size="sm" loading={isLoading}>
              Send report
            </Button>
          </div>
        </form>
      )}
    </details>
  );
}
