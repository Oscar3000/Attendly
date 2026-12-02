import type { Metadata } from "next";
import Link from "next/link";
import { requireOperator } from "@/server/auth/require-operator";
import { staffRepo } from "@/server/repositories/staff.repo";
import { AddStaffForm, StaffRoleForm } from "@/components/operator/staff-forms";
import { PendingButton } from "@/components/operator/user-actions";
import { formatDate } from "@/lib/utils";
import { OPERATOR_ROLE_SUMMARIES } from "@/lib/operator-roles";
import { addStaff, revokeStaffInvite, setStaffRole } from "./actions";

export const metadata: Metadata = { title: "Staff · Operator console" };

/**
 * Attendly's staff (T-704), owner only: who has which role, add someone by email (an existing
 * account at once, anyone else by invite), change or remove a role, revoke an invite
 */
export default async function OperatorStaffPage() {
  const operator = await requireOperator({ staff: ["manage"] });
  const [staff, invites] = await Promise.all([staffRepo.list(), staffRepo.listInvites()]);

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">Staff</h1>
      <p className="mt-2 max-w-[640px] text-slate">
        Owners manage staff. There is always at least one owner. Every change is recorded and
        emailed to the person and to you.
      </p>

      <div className="mt-6 overflow-x-auto rounded-[20px] bg-card">
        <table className="w-full border-collapse text-left">
          <thead className="font-mono text-xs text-slate">
            <tr className="border-b-[1.5px] border-line">
              <th className="px-3.5 py-3 font-medium">Staff member</th>
              <th className="px-3.5 py-3 font-medium">Last sign-in</th>
              <th className="px-3.5 py-3 font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((member) => (
              <tr key={member.id} className="border-b-[1.5px] border-line last:border-b-0">
                <td className="px-3.5 py-2">
                  <Link
                    href={`/dashboard/operator/users/${member.id}`}
                    className="flex min-h-11 flex-col justify-center"
                  >
                    <span className="font-semibold underline-offset-2 hover:underline">
                      {member.name}
                      {member.id === operator.user.id && (
                        <span className="font-normal text-slate"> (you)</span>
                      )}
                    </span>
                    <span className="font-mono text-xs text-slate">{member.email}</span>
                  </Link>
                </td>
                <td className="px-3.5 py-2 whitespace-nowrap text-slate">
                  {member.lastSignIn ? formatDate(member.lastSignIn) : "—"}
                </td>
                <td className="px-3.5 py-2">
                  <StaffRoleForm
                    // Remount after a change, so the select shows the saved role
                    key={member.role}
                    action={setStaffRole.bind(null, member.id)}
                    role={member.role}
                    userId={member.id}
                    name={member.name}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid max-w-[720px] gap-4">
        <section
          aria-labelledby="add-heading"
          className="rounded-2xl border-[1.5px] border-line bg-card p-5"
        >
          <h2 id="add-heading" className="mb-3 font-semibold">
            Add a staff member
          </h2>
          <AddStaffForm action={addStaff} />
        </section>

        {invites.length > 0 && (
          <section aria-labelledby="invites-heading">
            <h2 id="invites-heading" className="mb-2 font-semibold">
              Pending invites
            </h2>
            <ul className="divide-y-[1.5px] divide-line rounded-2xl bg-card">
              {invites.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[13px] break-all">{invite.email}</p>
                    <p className="text-sm text-slate">
                      {OPERATOR_ROLE_SUMMARIES[invite.role].label}
                      {invite.invitedBy ? ` · invited by ${invite.invitedBy}` : ""} · expires{" "}
                      {formatDate(invite.expiresAt)}
                    </p>
                  </div>
                  <form action={revokeStaffInvite.bind(null, invite.id)}>
                    <PendingButton variant="outline">Revoke</PendingButton>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
