"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { REPLY_MAX } from "@/lib/vendor-reviews";
import { fieldErrorsFrom } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { useReplyToReviewMutation } from "@/store/vendorApi";

/**
 * The vendor's one reply to a review (T-817b), folded away until they choose to write it.
 * Shown under the review on their public page; the reviewer is emailed
 */
export function ReplyForm({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string>();
  const [send, { isLoading }] = useReplyToReviewMutation();
  const fieldId = `reply-${reviewId}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await send({ id: reviewId, reply }).unwrap();
      router.refresh();
    } catch (failure) {
      const status = (failure as { status?: number }).status;
      setError(
        fieldErrorsFrom<"reply">(failure)?.reply ??
          (status === 409
            ? "You've already replied to this review. Reload the page."
            : "Couldn't post your reply. Please try again."),
      );
    }
  };

  return (
    <details className="mt-4">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline">
        Reply
      </summary>
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-2 flex flex-col gap-3">
        <label htmlFor={fieldId} className="text-[15px] font-semibold">
          Your reply
        </label>
        <textarea
          id={fieldId}
          rows={3}
          maxLength={REPLY_MAX}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : `${fieldId}-hint`}
          className="w-full resize-y rounded-[14px] border-[1.5px] border-line bg-card px-4 py-3"
        />
        {error ? (
          <p id={`${fieldId}-error`} role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : (
          <p id={`${fieldId}-hint`} className="text-sm text-slate">
            Everyone sees it under the review, and you can reply only once, so take a moment.
          </p>
        )}
        <div>
          <Button type="submit" variant="secondary" size="sm" disabled={isLoading}>
            {isLoading ? "Posting…" : "Post reply"}
          </Button>
        </div>
      </form>
    </details>
  );
}
