"use client";

import { useActionState } from "react";
import type { GrantFormState } from "@/app/dashboard/operator/placements/actions";
import { PendingButton } from "./user-actions";

const fieldClass = "h-12 w-full rounded-xl border-0 bg-graphite px-3.5 text-paper";
const labelClass = "flex flex-col gap-1.5 text-sm font-semibold";

interface GrantPlacementFormProps {
  action: (state: GrantFormState, formData: FormData) => Promise<GrantFormState>;
  categories: { value: string; label: string }[];
  months: { value: string; label: string }[];
}

/**
 * Grant a free month (T-809): the same row a paid placement makes, source MANUAL. The server
 * action checks the vendor and records it
 */
export function GrantPlacementForm({ action, categories, months }: GrantPlacementFormProps) {
  const [state, formAction] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-3.5 rounded-3xl bg-ink p-7 text-paper">
      <h2 className="font-display text-2xl font-extrabold tracking-tight">Grant a free month</h2>
      <p className="text-sm text-mist">
        For launch partners and trials. The vendor shows in that category&apos;s homepage tab for
        the month, and it ends on its own.
      </p>
      <label className={labelClass}>
        Vendor page address
        <input
          name="slug"
          required
          placeholder="e.g. mama-t-s-kitchen"
          autoCapitalize="none"
          spellCheck={false}
          className={fieldClass}
        />
      </label>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className={labelClass}>
          Category
          <select name="category" required defaultValue="" className={fieldClass}>
            <option value="" disabled>
              Choose
            </option>
            {categories.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Month
          <select name="month" required defaultValue={months[0]?.value} className={fieldClass}>
            {months.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={labelClass}>
        Audit note <span className="font-normal text-mist">(why, who agreed)</span>
        <input name="note" maxLength={200} className={fieldClass} />
      </label>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-ember">
          {state.error}
        </p>
      )}
      {state.granted && (
        <p role="status" className="text-sm font-semibold text-lime">
          Granted and recorded. {state.granted}
        </p>
      )}
      <div>
        <PendingButton variant="light">Grant placement</PendingButton>
      </div>
    </form>
  );
}

// End a running placement or cancel an upcoming one, after a confirmation
export function EndPlacementForm({
  action,
  label,
  confirmation,
}: {
  action: () => Promise<void>;
  label: string;
  confirmation: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(confirmation)) e.preventDefault();
      }}
    >
      <PendingButton variant="danger">{label}</PendingButton>
    </form>
  );
}
