"use client";

import { useActionState } from "react";
import { OPERATOR_ROLE_SUMMARIES, OPERATOR_ROLES, type OperatorRole } from "@/lib/operator-roles";
import type { StaffFormState } from "@/app/dashboard/operator/staff/actions";
import { PendingButton } from "./user-actions";

/**
 * The Staff page's forms (T-704). The server actions check the owner and the last-owner rule;
 * these collect input and show the result
 */

type StaffAction = (state: StaffFormState, formData: FormData) => Promise<StaffFormState>;

const fieldClasses = "h-11 w-full rounded-xl border-[1.5px] border-line bg-card px-3";

function RoleOptions() {
  return OPERATOR_ROLES.map((role) => (
    <option key={role} value={role}>
      {OPERATOR_ROLE_SUMMARIES[role].label}
    </option>
  ));
}

export function AddStaffForm({ action }: { action: StaffAction }) {
  const [state, formAction] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <div>
          <label htmlFor="staff-email" className="mb-1.5 block text-[15px] font-semibold">
            Email
          </label>
          <input
            id="staff-email"
            name="email"
            type="email"
            required
            autoComplete="off"
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "add-staff-error" : undefined}
            className={fieldClasses}
          />
        </div>
        <div>
          <label htmlFor="staff-role" className="mb-1.5 block text-[15px] font-semibold">
            Role
          </label>
          <select id="staff-role" name="role" defaultValue="support" className={fieldClasses}>
            <RoleOptions />
          </select>
        </div>
      </div>
      <p className="text-sm text-slate">
        An existing account gets the role at once. Anyone else gets an invite link by email.
      </p>
      {state.error && (
        <p id="add-staff-error" role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.notice && (
        <div role="status" className="rounded-xl bg-sand p-3 text-[15px]">
          <p>{state.notice}</p>
          {state.inviteUrl && (
            <input
              readOnly
              aria-label="Invite link"
              value={state.inviteUrl}
              onFocus={(event) => event.currentTarget.select()}
              className={`${fieldClasses} mt-2 font-mono text-[13px]`}
            />
          )}
        </div>
      )}
      <div>
        <PendingButton variant="secondary">Add staff member</PendingButton>
      </div>
    </form>
  );
}

// One staff member's role: change it or remove it
export function StaffRoleForm({
  action,
  role,
  userId,
  name,
}: {
  action: StaffAction;
  role: OperatorRole;
  userId: string;
  name: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const id = `role-${userId}`;

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">
          {`Role for ${name}`}
        </label>
        <select id={id} name="role" defaultValue={role} className={`${fieldClasses} w-36`}>
          <RoleOptions />
          <option value="remove">Remove from staff</option>
        </select>
        <PendingButton variant="outline">Save</PendingButton>
      </div>
      {state.error && (
        <p role="alert" className="max-w-[320px] text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
