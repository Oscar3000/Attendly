"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BanFormState } from "@/app/dashboard/operator/users/actions";

/**
 * The operator console's account controls (T-703). The server actions do the checking; these
 * only collect input and show progress
 */

// A form's submit button that shows the form is being sent
export function PendingButton({
  children,
  variant,
  name,
  value,
}: {
  children: string;
  variant: "secondary" | "danger" | "outline" | "light";
  // For a form with more than one submit button: which one was pressed
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant={variant} loading={pending} name={name} value={value}>
      {children}
    </Button>
  );
}

interface BanFormProps {
  action: (state: BanFormState, formData: FormData) => Promise<BanFormState>;
}

export function BanForm({ action }: BanFormProps) {
  const [state, formAction] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div>
        <label htmlFor="reason" className="mb-1.5 block text-[15px] font-semibold">
          Reason{" "}
          <span className="font-normal text-slate">(the user sees this when they log in)</span>
        </label>
        <input
          id="reason"
          name="reason"
          required
          maxLength={200}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "ban-error" : undefined}
          className={cn(
            "h-11 w-full rounded-xl border-[1.5px] bg-card px-3",
            state.error ? "border-danger" : "border-line",
          )}
        />
      </div>
      <div>
        <label htmlFor="until" className="mb-1.5 block text-[15px] font-semibold">
          Until
        </label>
        <select
          id="until"
          name="until"
          defaultValue="indefinitely"
          className="h-11 w-full rounded-xl border-[1.5px] border-line bg-card px-3"
        >
          <option value="indefinitely">Lifted by an operator</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
        </select>
      </div>
      {state.error && (
        <p id="ban-error" role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div>
        <PendingButton variant="danger">Ban and sign out everywhere</PendingButton>
      </div>
    </form>
  );
}

// An account's role, and a ban in force
export function RoleChip({ role, banned }: { role: string; banned: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span
        className={cn(
          "rounded-full px-2 py-0.5 font-mono text-xs",
          role === "user" ? "bg-sand text-ink" : "bg-ink text-paper",
        )}
      >
        {role}
      </span>
      {banned && (
        <span className="rounded-full border-[1.5px] border-danger px-2 py-0.5 font-mono text-xs text-danger">
          banned
        </span>
      )}
    </span>
  );
}
