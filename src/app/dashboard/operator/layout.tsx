import Link from "next/link";
import { OPERATOR_ROLE_SUMMARIES, roleHasPermission } from "@/lib/operator-roles";
import { requireOperator } from "@/server/auth/require-operator";
import { CONSOLE_SECTIONS } from "@/components/operator/console-sections";
import { ConsoleNav } from "@/components/operator/console-nav";

/**
 * The operator console (T-702): Attendly staff only. Signed out -> /login; any other account
 * gets a 404, so the console doesn't announce itself. Each page checks its own permission too,
 * since a layout doesn't run again on every navigation. The dashboard's app header is left
 * out here (HideDashboardChrome); this header replaces it
 */
export default async function OperatorLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = await requireOperator();
  const sections = CONSOLE_SECTIONS.filter(
    ({ permission }) => !permission || roleHasPermission(role, permission),
  ).map(({ href, label }) => ({ href, label }));

  return (
    <>
      <header className="bg-ink px-6 text-paper">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/operator"
              className="inline-flex min-h-11 items-center font-display text-2xl font-extrabold tracking-tight"
            >
              attendly
            </Link>
            <span className="rounded-full bg-ember px-2.5 py-1 font-mono text-xs font-medium text-ink">
              OPERATOR
            </span>
          </div>
          <nav aria-label="Account" className="flex items-center gap-1 text-[15px] font-medium">
            <span className="px-3 text-mist">
              {user.name} · {OPERATOR_ROLE_SUMMARIES[role].label.toLowerCase()}
            </span>
            <Link href="/dashboard" className="inline-flex min-h-11 items-center px-3">
              Leave console
            </Link>
          </nav>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1360px] gap-6 p-6 md:grid-cols-[220px_minmax(0,1fr)] md:items-start">
        <ConsoleNav sections={sections} />
        <main className="min-w-0">{children}</main>
      </div>
    </>
  );
}
