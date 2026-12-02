"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current-user";
import { sendStaffEmails, staffReceiptEmail } from "@/server/operator/staff-emails";
import { articled, StaffChangeError, staffRepo } from "@/server/repositories/staff.repo";

// Accepts a staff invite (T-704) for the signed-in account and opens the console. When it can't
// (used, revoked, expired, another email), back to the invite page, which says why
export async function acceptStaffInvite(token: string): Promise<void> {
  const invitePath = `/staff-invite/${encodeURIComponent(token)}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(invitePath)}`);

  let accepted;
  try {
    accepted = await staffRepo.acceptInvite(token, user);
  } catch (error) {
    if (error instanceof StaffChangeError) redirect(invitePath);
    throw error;
  }

  if (accepted.invitedBy) {
    await sendStaffEmails(
      staffReceiptEmail(
        accepted.invitedBy.email,
        `${user.name} (${user.email}) accepted your invite and is now ${articled(accepted.role)} on the Attendly staff.`,
      ),
    );
  }
  redirect("/dashboard/operator");
}
