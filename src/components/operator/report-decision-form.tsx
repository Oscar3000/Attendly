"use client";

import { useActionState } from "react";
import { cn } from "@/lib/utils";
import type { ReportFormState } from "@/app/dashboard/operator/reports/actions";
import { PendingButton } from "./user-actions";

interface ReportDecisionFormProps {
  reportId: string;
  action: (state: ReportFormState, formData: FormData) => Promise<ReportFormState>;
  maxResolution: number;
}

/**
 * Resolve or dismiss a report with a note for staff (T-707). The server action checks the
 * permission and records the decision; this only collects input and shows the result
 */
export function ReportDecisionForm({ reportId, action, maxResolution }: ReportDecisionFormProps) {
  const [state, formAction] = useActionState(action, {});
  const noteId = `resolution-${reportId}`;
  const messageId = `report-message-${reportId}`;

  if (state.done) {
    return (
      <p role="status" className="border-t-[1.5px] border-line pt-4 font-semibold">
        {state.done}
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-2 border-t-[1.5px] border-line pt-4">
      <label htmlFor={noteId} className="text-[15px] font-semibold">
        What you did, or why there&apos;s nothing to do{" "}
        <span className="font-normal text-slate">(staff only; the reporter isn&apos;t told)</span>
      </label>
      <textarea
        id={noteId}
        name="resolution"
        rows={2}
        required
        maxLength={maxResolution}
        placeholder="e.g. Photos match Lumen Studios' gallery. Suspended the listing."
        aria-invalid={state.error ? true : undefined}
        aria-describedby={state.error ? messageId : undefined}
        className={cn(
          "w-full rounded-xl border-[1.5px] bg-card px-3 py-2",
          state.error ? "border-danger" : "border-line",
        )}
      />
      <div className="flex flex-wrap gap-2">
        <PendingButton variant="secondary" name="decision" value="RESOLVED">
          Resolve
        </PendingButton>
        <PendingButton variant="outline" name="decision" value="DISMISSED">
          Dismiss
        </PendingButton>
      </div>
      {state.error && (
        <p id={messageId} role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
