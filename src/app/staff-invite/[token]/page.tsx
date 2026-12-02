import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/server/auth/current-user";
import { staffRepo } from "@/server/repositories/staff.repo";
import { PendingButton } from "@/components/operator/user-actions";
import { buttonClasses } from "@/components/ui/button";
import { ErrorScreen } from "@/components/ui/error-screen";
import { OPERATOR_ROLE_SUMMARIES } from "@/lib/operator-roles";
import { acceptStaffInvite } from "./actions";

// The URL is a credential: keep it out of search engines and Referer headers
export const metadata: Metadata = {
  title: "Staff invite · Attendly",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const UNUSABLE = {
  accepted: "This invite has already been used.",
  revoked: "This invite was withdrawn. Ask the owner who sent it for a new one.",
  expired: "This invite has expired. Ask the owner who sent it for a new one.",
} as const;

/**
 * A staff invite (T-704): the owner emailed this link to someone with no account. They sign up
 * or log in with that email, come back here, and accept
 */
export default async function StaffInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, user] = await Promise.all([staffRepo.findInvite(token), getCurrentUser()]);
  const here = `/staff-invite/${encodeURIComponent(token)}`;

  if (invite?.status !== "pending") {
    return (
      <ErrorScreen
        label="Staff invite"
        title="Can't use this invite"
        detail={invite ? UNUSABLE[invite.status] : "This link isn't a staff invite."}
      >
        <Link href="/dashboard" className={buttonClasses({ variant: "secondary" })}>
          Go to your dashboard
        </Link>
      </ErrorScreen>
    );
  }

  const { label, summary } = OPERATOR_ROLE_SUMMARIES[invite.role];
  const inviter = invite.invitedBy?.name ?? "An owner";
  const detail = `${inviter} invited ${invite.email} to join as ${label}. ${summary}`;
  const next = `?next=${encodeURIComponent(here)}`;

  if (!user) {
    return (
      <ErrorScreen label="Staff invite" title="Join the Attendly staff" detail={detail}>
        <p className="text-center text-[15px] text-slate">
          Sign up or log in with {invite.email}, and you&apos;ll come back here to accept.
        </p>
        <Link href={`/signup${next}`} className={buttonClasses({ variant: "secondary" })}>
          Sign up
        </Link>
        <Link href={`/login${next}`} className={buttonClasses({ variant: "outline" })}>
          Log in
        </Link>
      </ErrorScreen>
    );
  }

  if (user.email.toLowerCase() !== invite.email) {
    return (
      <ErrorScreen label="Staff invite" title="Wrong account" detail={detail}>
        <p className="text-center text-[15px] text-slate">
          You&apos;re logged in as {user.email}. Log out, then open this link again and log in with{" "}
          {invite.email}.
        </p>
        <Link href="/account" className={buttonClasses({ variant: "outline" })}>
          Your account
        </Link>
      </ErrorScreen>
    );
  }

  return (
    <ErrorScreen label="Staff invite" title="Join the Attendly staff" detail={detail}>
      <form action={acceptStaffInvite.bind(null, token)} className="flex flex-col">
        <PendingButton variant="secondary">{`Accept and join as ${label}`}</PendingButton>
      </form>
    </ErrorScreen>
  );
}
