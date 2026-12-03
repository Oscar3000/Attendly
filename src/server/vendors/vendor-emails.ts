/**
 * Verification emails (T-806): operators hear when a profile is waiting for review, and the
 * vendor hears the decision. Sending never fails the change: it's saved, and the dashboards
 * show it
 */
import "server-only";
import { linkEmail } from "@/server/auth/auth-emails";
import { prisma } from "@/server/db/client";
import { sendEmail, type Email } from "@/server/email/send-email";
import { operatorRoleOf, roleHasPermission } from "@/lib/operator-roles";
import { absoluteUrl } from "@/lib/utils";

const QUEUE_URL = () => absoluteUrl("/dashboard/operator/verifications");
const DASHBOARD_URL = () => absoluteUrl("/dashboard/vendor");

// `resubmitted`: a reviewed change on a verified profile sent it back (T-804)
export function reviewRequestedEmail(
  to: string,
  businessName: string,
  reason: "submitted" | "changed",
): Email {
  return linkEmail(
    to,
    `Vendor to verify: ${businessName}`,
    reason === "submitted"
      ? `${businessName} submitted their business for verification.`
      : `${businessName} changed details we verified (their business name, type, registration number or country), so their profile needs checking again.`,
    "Open the verification queue",
    QUEUE_URL(),
    "The queue is oldest first. You're getting this because your staff role can verify vendors.",
  );
}

export function verifiedEmail(to: string, businessName: string): Email {
  return linkEmail(
    to,
    `${businessName} is verified on Attendly`,
    `We've verified ${businessName}. Publish your page when it's ready, and you'll appear in the Attendly vendor directory.`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "Your documents are deleted 30 days after our decision; they're never shown on your page.",
  );
}

export function rejectedEmail(to: string, businessName: string, reason: string): Email {
  return linkEmail(
    to,
    `We couldn't verify ${businessName} yet`,
    `We couldn't verify ${businessName}. Our reviewer wrote: "${reason}" Fix what they asked for, upload your documents again and resubmit.`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "Questions? Reply to this email.",
  );
}

// Every operator whose role can verify vendors (owners and admins)
export async function verifierEmails(): Promise<string[]> {
  const staff = await prisma.user.findMany({
    where: { role: { not: null }, NOT: { role: "user" } },
    select: { email: true, role: true },
  });
  return staff
    .filter(({ role }) => {
      const operatorRole = operatorRoleOf(role);
      return operatorRole && roleHasPermission(operatorRole, { vendor: ["verify"] });
    })
    .map(({ email }) => email);
}

export async function sendVendorEmails(...emails: Email[]): Promise<void> {
  const results = await Promise.allSettled(emails.map((email) => sendEmail(email)));
  for (const result of results) {
    if (result.status === "rejected") console.error("[vendors] email not sent:", result.reason);
  }
}

// Tell the verifiers a profile is waiting
export async function notifyVerifiers(
  businessName: string,
  reason: "submitted" | "changed",
): Promise<void> {
  const recipients = await verifierEmails();
  await sendVendorEmails(...recipients.map((to) => reviewRequestedEmail(to, businessName, reason)));
}
