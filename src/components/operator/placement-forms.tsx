"use client";

import { useActionState } from "react";
import type { GrantFormState, OrderFormState } from "@/app/dashboard/operator/placements/actions";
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

type OrderAction = (state: OrderFormState, formData: FormData) => Promise<OrderFormState>;

/**
 * An order awaiting payment (T-814a): mark it paid with the bank's reference once the transfer
 * is in the account, or cancel it. Both are audited
 */
export function OrderActions({
  reference,
  amount,
  confirm,
  cancel,
}: {
  reference: string;
  // "₦50,000"
  amount: string;
  confirm: OrderAction;
  cancel: OrderAction;
}) {
  const [paid, paidAction] = useActionState(confirm, {});
  const [cancelled, cancelAction] = useActionState(cancel, {});
  const message = paid.error ?? cancelled.error;
  const done = paid.done ?? cancelled.done;

  return (
    <div className="flex flex-col gap-2">
      <form
        action={paidAction}
        onSubmit={(e) => {
          if (!window.confirm(`Mark ${reference} paid? Check that ${amount} arrived first.`)) {
            e.preventDefault();
          }
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">
          Bank reference
          <input
            name="paymentRef"
            required
            minLength={3}
            maxLength={100}
            placeholder="Session ID or transfer reference"
            className="h-11 w-full rounded-xl border-[1.5px] border-line bg-paper px-3 font-normal"
          />
        </label>
        <PendingButton variant="secondary">Mark paid</PendingButton>
      </form>
      <form
        action={cancelAction}
        onSubmit={(e) => {
          if (
            !window.confirm(`Cancel ${reference}? Only if nothing was paid, or it was refunded.`)
          ) {
            e.preventDefault();
          }
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">
          Note <span className="font-normal text-slate">(optional, for the audit log)</span>
          <input
            name="note"
            maxLength={200}
            className="h-11 w-full rounded-xl border-[1.5px] border-line bg-paper px-3 font-normal"
          />
        </label>
        <PendingButton variant="danger">Cancel order</PendingButton>
      </form>
      {message && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {message}
        </p>
      )}
      {done && !message && (
        <p role="status" className="text-sm font-semibold">
          {done}
        </p>
      )}
    </div>
  );
}
