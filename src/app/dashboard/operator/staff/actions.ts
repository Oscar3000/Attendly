"use server";

/**
 * The Staff page's actions (T-704), owner only. Each checks `staff: ["manage"]`, saves the
 * change with its audit row (in the repository), then emails both sides
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOperator, type Operator } from "@/server/auth/require-operator";
import { canSendEmail } from "@/server/email/send-email";
import {
  roleChangedEmail,
  sendStaffEmails,
  staffInviteEmail,
  staffReceiptEmail,
} from "@/server/operator/staff-emails";
import {
  articled,
  STAFF_INVITE_DAYS,
  StaffChangeError,
  staffRepo,
} from "@/server/repositories/staff.repo";
import { OPERATOR_ROLES, roleHasPermission, type OperatorRole } from "@/lib/operator-roles";
import { absoluteUrl } from "@/lib/utils";

const STAFF_PATH = "/dashboard/operator/staff";

export interface StaffFormState {
  error?: string;
  notice?: string;
  // An invite link, shown once so it can be shared another way
  inviteUrl?: string;
}

const addSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter an email address."),
  role: z.enum(OPERATOR_ROLES, { message: "Choose a role." }),
});

const roleSchema = z.enum([...OPERATOR_ROLES, "remove"]);

const describe = (person: { name: string; email: string }) => `${person.name} (${person.email})`;

// Adds an existing account to the staff, or invites an email that has no account yet
export async function addStaff(
  _state: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  const operator = await requireOperator({ staff: ["manage"] });
  const parsed = addSchema.safeParse({ email: formData.get("email"), role: formData.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { email, role } = parsed.data;

  const account = await staffRepo.findAccountByEmail(email);
  if (!account) return invite(operator, email, role);

  try {
    await staffRepo.setRole(operator, account.id, role);
  } catch (error) {
    if (error instanceof StaffChangeError) return { error: error.message };
    throw error;
  }
  await sendStaffEmails(
    roleChangedEmail(account.email, role, operator.user.name),
    staffReceiptEmail(
      operator.user.email,
      `You made ${describe(account)} ${articled(role)} on the Attendly staff.`,
    ),
  );
  revalidatePath(STAFF_PATH);
  return { notice: `${account.name} is now ${articled(role)}.` };
}

async function invite(
  operator: Operator,
  email: string,
  role: OperatorRole,
): Promise<StaffFormState> {
  const { token } = await staffRepo.invite(operator, email, role);
  const url = absoluteUrl(`/staff-invite/${token}`);
  if (canSendEmail()) {
    await sendStaffEmails(
      staffInviteEmail(email, role, operator.user.name, url, STAFF_INVITE_DAYS),
      staffReceiptEmail(
        operator.user.email,
        `You invited ${email} to join the Attendly staff as ${articled(role)}.`,
      ),
    );
  }
  revalidatePath(STAFF_PATH);
  return {
    notice: canSendEmail()
      ? `No account uses ${email} yet, so we emailed them an invite. It works for ${STAFF_INVITE_DAYS} days.`
      : `No account uses ${email} yet. Email isn't set up, so send them this link yourself. It works for ${STAFF_INVITE_DAYS} days.`,
    inviteUrl: url,
  };
}

// Changes a staff member's role, or removes it ("remove")
export async function setStaffRole(
  userId: string,
  _state: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  const operator = await requireOperator({ staff: ["manage"] });
  const parsed = roleSchema.safeParse(formData.get("role"));
  if (!parsed.success) return { error: "Choose a role." };
  const role = parsed.data === "remove" ? null : parsed.data;

  const target = (await staffRepo.list()).find((member) => member.id === userId);
  if (!target) return { error: "They aren't on the staff any more." };
  try {
    await staffRepo.setRole(operator, userId, role);
  } catch (error) {
    if (error instanceof StaffChangeError) return { error: error.message };
    throw error;
  }

  const self = userId === operator.user.id;
  await sendStaffEmails(
    roleChangedEmail(target.email, role, operator.user.name),
    ...(self
      ? []
      : [
          staffReceiptEmail(
            operator.user.email,
            role
              ? `You made ${describe(target)} ${articled(role)} on the Attendly staff.`
              : `You removed ${describe(target)} from the Attendly staff.`,
          ),
        ]),
  );
  // Demoting yourself closes this page to you
  if (self && !(role && roleHasPermission(role, { staff: ["manage"] }))) {
    redirect(role ? "/dashboard/operator" : "/dashboard");
  }
  revalidatePath(STAFF_PATH);
  return {};
}

export async function revokeStaffInvite(inviteId: string): Promise<void> {
  const operator = await requireOperator({ staff: ["manage"] });
  await staffRepo.revokeInvite(operator, inviteId);
  revalidatePath(STAFF_PATH);
}
