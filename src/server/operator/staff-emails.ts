/**
 * Staff emails (T-704). Both sides of every change hear about it: the person whose role
 * changed, and the owner who changed it (or who sent the invite, when it's accepted)
 */
import "server-only";
import { OPERATOR_ROLE_SUMMARIES, type OperatorRole } from "@/lib/operator-roles";
import { escapeHtml, linkEmail } from "@/server/auth/auth-emails";
import { sendEmail, type Email } from "@/server/email/send-email";
import { absoluteUrl } from "@/lib/utils";

const CONSOLE_URL = () => absoluteUrl("/dashboard/operator");
const label = (role: OperatorRole) => OPERATOR_ROLE_SUMMARIES[role].label;

function plainEmail(to: string, subject: string, lines: string[]): Email {
  return {
    to,
    subject,
    text: lines.join("\n\n"),
    html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n"),
  };
}

export function staffInviteEmail(
  to: string,
  role: OperatorRole,
  inviter: string,
  url: string,
  days: number,
): Email {
  return linkEmail(
    to,
    "You're invited to the Attendly staff",
    `${inviter} invited you to join the Attendly staff as ${label(role)}. ${OPERATOR_ROLE_SUMMARIES[role].summary} Sign up or log in with this email address, then accept.`,
    "Accept the invite",
    url,
    `The link works once and expires in ${days} days. If you weren't expecting this, you can ignore this email.`,
  );
}

// To the person whose role changed. null = removed from the staff
export function roleChangedEmail(to: string, role: OperatorRole | null, by: string): Email {
  return role
    ? linkEmail(
        to,
        `You're now ${label(role)} on the Attendly staff`,
        `${by} made you ${label(role)} on the Attendly staff. ${OPERATOR_ROLE_SUMMARIES[role].summary}`,
        "Open the console",
        CONSOLE_URL(),
        "If you think this is a mistake, reply to the owner who changed it.",
      )
    : plainEmail(to, "You're no longer on the Attendly staff", [
        `${by} removed your staff role on Attendly. Your account and events are unchanged, but the operator console is closed to you.`,
        "If you think this is a mistake, reply to the owner who changed it.",
      ]);
}

// To the owner who made a change, or whose invite was accepted
export function staffReceiptEmail(to: string, summary: string): Email {
  return plainEmail(to, "Attendly staff change", [
    summary,
    `Every staff change is recorded in the audit trail. Console: ${CONSOLE_URL()}`,
  ]);
}

// Sends each email and logs a failure instead of throwing: the change is already saved, and
// the console shows it
export async function sendStaffEmails(...emails: Email[]): Promise<void> {
  const results = await Promise.allSettled(emails.map((email) => sendEmail(email)));
  for (const result of results) {
    if (result.status === "rejected") console.error("[staff] email not sent:", result.reason);
  }
}
