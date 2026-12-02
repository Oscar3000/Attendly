import type { Metadata } from "next";
import Link from "next/link";
import { requireOperator } from "@/server/auth/require-operator";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { RoleChip } from "@/components/operator/user-actions";
import { buttonClasses } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Users · Operator console" };

interface UsersPageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

/**
 * Every account, newest first, searchable by email or name (T-703). A plain GET form, so a
 * search is a link that can be shared with another operator
 */
export default async function OperatorUsersPage({ searchParams }: UsersPageProps) {
  await requireOperator({ user: ["list"] });
  const { q = "", page = "1" } = await searchParams;
  const result = await operatorUserRepo.search({ search: q, page: Number(page) || 1 });

  const pageHref = (target: number) => {
    const params = new URLSearchParams({ ...(q ? { q } : {}), page: String(target) });
    return `/dashboard/operator/users?${params}`;
  };

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">Users</h1>
      <form role="search" className="mt-4 flex max-w-[560px] gap-2">
        <label htmlFor="q" className="sr-only">
          Search by email or name
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search by email or name"
          className="h-12 min-w-0 flex-1 rounded-full border-[1.5px] border-line bg-card px-[18px]"
        />
        <button type="submit" className={buttonClasses({ variant: "secondary", size: "sm" })}>
          Search
        </button>
      </form>

      <p className="mt-4 text-[15px] text-slate" role="status">
        {result.total === 0
          ? q
            ? `No accounts match “${q}”.`
            : "No accounts yet."
          : `${result.total} ${result.total === 1 ? "account" : "accounts"}${q ? ` matching “${q}”` : ""}`}
      </p>

      {result.users.length > 0 && (
        <div className="mt-2 overflow-x-auto rounded-[20px] bg-card">
          <table className="w-full border-collapse text-left">
            <thead className="font-mono text-xs text-slate">
              <tr className="border-b-[1.5px] border-line">
                <th className="px-3.5 py-3 font-medium">User</th>
                <th className="px-3.5 py-3 font-medium">Signed up</th>
                <th className="px-3.5 py-3 font-medium">Email</th>
                <th className="px-3.5 py-3 font-medium">Events</th>
                <th className="px-3.5 py-3 font-medium">Role</th>
              </tr>
            </thead>
            <tbody>
              {result.users.map((user) => (
                <tr key={user.id} className="border-b-[1.5px] border-line last:border-b-0">
                  <td className="px-3.5 py-2">
                    <Link
                      href={`/dashboard/operator/users/${user.id}`}
                      className="flex min-h-11 flex-col justify-center"
                    >
                      <span className="font-semibold underline-offset-2 hover:underline">
                        {user.name}
                      </span>
                      <span className="font-mono text-xs text-slate">{user.email}</span>
                    </Link>
                  </td>
                  <td className="px-3.5 py-2 whitespace-nowrap text-slate">
                    {formatDate(user.createdAt)}
                  </td>
                  <td className="px-3.5 py-2 whitespace-nowrap">
                    {user.emailVerified ? "Verified" : "Not verified"}
                  </td>
                  <td className="px-3.5 py-2">{user.events}</td>
                  <td className="px-3.5 py-2">
                    <RoleChip role={user.role} banned={user.banned} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.pageCount > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center gap-3 text-[15px]">
          {result.page > 1 && (
            <Link
              href={pageHref(result.page - 1)}
              className={buttonClasses({ variant: "outline", size: "sm" })}
            >
              Previous
            </Link>
          )}
          <span className="text-slate">
            Page {result.page} of {result.pageCount}
          </span>
          {result.page < result.pageCount && (
            <Link
              href={pageHref(result.page + 1)}
              className={buttonClasses({ variant: "outline", size: "sm" })}
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
