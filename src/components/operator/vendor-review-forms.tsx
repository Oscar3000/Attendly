"use client";

import { useActionState } from "react";
import { cn } from "@/lib/utils";
import type { ReviewFormState } from "@/app/dashboard/operator/verifications/actions";
import { PendingButton } from "./user-actions";

interface VendorReviewFormsProps {
  vendorId: string;
  businessName: string;
  approve: (state: ReviewFormState) => Promise<ReviewFormState>;
  reject: (state: ReviewFormState, formData: FormData) => Promise<ReviewFormState>;
  maxReason: number;
}

/**
 * Approve, or reject with a reason the vendor sees (T-806). The server actions check and
 * record the decision; these only collect input and show the result
 */
export function VendorReviewForms({
  vendorId,
  businessName,
  approve,
  reject,
  maxReason,
}: VendorReviewFormsProps) {
  const [approved, approveAction] = useActionState(approve, {});
  const [rejected, rejectAction] = useActionState(reject, {});
  const reasonId = `reason-${vendorId}`;
  const errorId = `review-error-${vendorId}`;
  const error = approved.error ?? rejected.error;

  return (
    <div className="grid gap-4 border-t-[1.5px] border-line pt-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
      <form action={approveAction}>
        <PendingButton variant="secondary">{`Approve ${businessName}`}</PendingButton>
      </form>
      <form action={rejectAction} className="flex flex-col gap-2">
        <label htmlFor={reasonId} className="text-[15px] font-semibold">
          Or reject, saying what to fix{" "}
          <span className="font-normal text-slate">(the vendor sees this)</span>
        </label>
        <textarea
          id={reasonId}
          name="reason"
          rows={2}
          required
          maxLength={maxReason}
          placeholder="e.g. The scan is cut off at the RC number. Upload the full page."
          aria-invalid={rejected.error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            "w-full rounded-xl border-[1.5px] bg-card px-3 py-2",
            rejected.error ? "border-danger" : "border-line",
          )}
        />
        <div>
          <PendingButton variant="danger">Reject</PendingButton>
        </div>
      </form>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-danger md:col-span-2">
          {error}
        </p>
      )}
    </div>
  );
}
