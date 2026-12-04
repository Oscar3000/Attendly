"use client";

import { useActionState } from "react";
import { cn } from "@/lib/utils";
import type { ModerationFormState } from "@/app/dashboard/operator/vendors/actions";
import { PendingButton } from "./user-actions";

/**
 * A moderation move with a reason the vendor sees (suspend, revoke verification) or a review's
 * author sees (hide, T-817c), or without (reinstate, show again). The server actions check and
 * record it
 */
export function ModerationForm({
  id,
  heading,
  explanation,
  action,
  submit,
  withReason,
  reasonHint = "the vendor sees this",
  maxReason = 500,
}: {
  id: string;
  heading: string;
  explanation: string;
  action: (state: ModerationFormState, formData: FormData) => Promise<ModerationFormState>;
  submit: string;
  withReason: boolean;
  // Who reads the reason
  reasonHint?: string;
  maxReason?: number;
}) {
  const [state, formAction] = useActionState(action, {});
  const reasonId = `${id}-reason`;
  const errorId = `${id}-error`;

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="rounded-2xl border-[1.5px] border-line bg-card p-5"
    >
      <h2 id={`${id}-heading`} className="font-semibold">
        {heading}
      </h2>
      <p className="mt-1 text-[15px] text-slate">{explanation}</p>
      <form action={formAction} className="mt-3 flex flex-col gap-3">
        {withReason && (
          <div>
            <label htmlFor={reasonId} className="mb-1.5 block text-[15px] font-semibold">
              Reason <span className="font-normal text-slate">({reasonHint})</span>
            </label>
            <textarea
              id={reasonId}
              name="reason"
              rows={2}
              required
              maxLength={maxReason}
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? errorId : undefined}
              className={cn(
                "w-full rounded-xl border-[1.5px] bg-card px-3 py-2",
                state.error ? "border-danger" : "border-line",
              )}
            />
          </div>
        )}
        {state.error && (
          <p id={errorId} role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
        {state.done && (
          <p role="status" className="text-sm font-semibold">
            {state.done}
          </p>
        )}
        <div>
          <PendingButton variant={withReason ? "danger" : "secondary"}>{submit}</PendingButton>
        </div>
      </form>
    </section>
  );
}
