import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOperator } from "@/server/auth/require-operator";
import { userAccess } from "@/server/operator/user-access";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { BanForm, PendingButton, RoleChip } from "@/components/operator/user-actions";
import { formatDate } from "@/lib/utils";
import { banUser, impersonateUser, unbanUser } from "../actions";

export const metadata: Metadata = { title: "User · Operator console" };

/**
 * One account (T-703): details, ban or lift a ban, and sign in as them to reproduce a problem.
 * Support sees the details only
 */
export default async function OperatorUserPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const operator = await requireOperator({ user: ["get"] });
  const user = await operatorUserRepo.findById((await params).userId);
  if (!user) notFound();
  const access = userAccess(operator, user);

  const summary = [
    `Signed up ${formatDate(user.createdAt)}`,
    user.emailVerified ? "email verified" : "email not verified",
    `${user.events} ${user.events === 1 ? "event" : "events"}`,
    `${user.sessions} signed-in ${user.sessions === 1 ? "session" : "sessions"}`,
  ].join(" · ");

  return (
    <>
      <Link
        href="/dashboard/operator/users"
        className="inline-flex min-h-11 items-center font-medium"
      >
        ← Users
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[13px] break-all text-slate">{user.email}</p>
          <h1 className="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight break-words">
            {user.name}
          </h1>
          <p className="mt-2 text-slate">{summary}</p>
        </div>
        <RoleChip role={user.role} banned={user.banned} />
      </div>

      <div className="mt-6 grid max-w-[720px] gap-4">
        {user.banned && (
          <section aria-labelledby="ban-heading" className="rounded-2xl bg-ink p-5 text-paper">
            <h2 id="ban-heading" className="font-semibold">
              Banned {user.banExpires ? `until ${formatDate(user.banExpires)}` : "until lifted"}
            </h2>
            <p className="mt-1 text-[15px] text-mist">{user.banReason}</p>
            {access.ban && (
              <form action={unbanUser.bind(null, user.id)} className="mt-3">
                <PendingButton variant="secondary">Lift ban</PendingButton>
              </form>
            )}
          </section>
        )}

        {access.ban && !user.banned && (
          <section
            aria-labelledby="ban-heading"
            className="rounded-2xl border-[1.5px] border-line bg-card p-5"
          >
            <h2 id="ban-heading" className="mb-3 font-semibold">
              Ban this account
            </h2>
            <BanForm action={banUser.bind(null, user.id)} />
          </section>
        )}

        {access.impersonate && (
          <section
            aria-labelledby="support-heading"
            className="rounded-2xl border-[1.5px] border-line bg-card p-5"
          >
            <h2 id="support-heading" className="font-semibold">
              Support
            </h2>
            <p className="mt-1 mb-3 text-[15px] text-slate">
              See the app as this user to reproduce a problem. Lasts an hour, shows a banner on
              every page, and starting and ending it are recorded.
            </p>
            <form action={impersonateUser.bind(null, user.id)}>
              <PendingButton variant="secondary">{`Sign in as ${user.name}`}</PendingButton>
            </form>
          </section>
        )}

        {access.reason && <p className="text-[15px] text-slate">{access.reason}</p>}
      </div>
    </>
  );
}
