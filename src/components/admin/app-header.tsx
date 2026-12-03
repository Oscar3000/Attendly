import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth/auth";
import { getCurrentUser } from "@/server/auth/current-user";
import { getOperator } from "@/server/auth/require-operator";
import { vendorRepo } from "@/server/repositories/vendor.repo";

/**
 * The dark bar across the top of every signed-in page. Attendly staff also get a link to the
 * operator console (T-702), and vendors links to their events and their vendor dashboard (T-803)
 */
export async function AppHeader() {
  const operator = await getOperator();
  const user = await getCurrentUser();
  const vendor = user ? await vendorRepo.getByUserId(user.id) : undefined;

  return (
    <header className="bg-ink px-6 text-paper">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 py-3">
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center font-display text-2xl font-extrabold tracking-tight text-paper"
        >
          attendly
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1 text-[15px] font-medium">
          {vendor && (
            <>
              <Link href="/dashboard" className="inline-flex min-h-11 items-center px-3">
                Your events
              </Link>
              <Link href="/dashboard/vendor" className="inline-flex min-h-11 items-center px-3">
                Vendor
              </Link>
            </>
          )}
          {operator && (
            <Link href="/dashboard/operator" className="inline-flex min-h-11 items-center px-3">
              Operator
            </Link>
          )}
          <Link href="/account" className="inline-flex min-h-11 items-center px-3">
            Account
          </Link>
          <form action={signOut}>
            <button type="submit" className="min-h-11 px-3 font-medium text-paper">
              Log out
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}

async function signOut() {
  "use server";
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}
