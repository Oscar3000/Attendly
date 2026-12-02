import type { Metadata } from "next";
import Link from "next/link";
import { OperatorTargetType } from "@prisma/client";
import { requireOperator } from "@/server/auth/require-operator";
import {
  auditTargetHref,
  operatorAuditRepo,
  type AuditFilters,
  type AuditRow,
} from "@/server/repositories/operator-audit.repo";
import { buttonClasses } from "@/components/ui/button";
import { roleHasPermission } from "@/lib/operator-roles";

export const metadata: Metadata = { title: "Audit · Operator console" };

type AuditSearchParams = Partial<
  Record<"operator" | "type" | "action" | "from" | "to" | "page", string>
>;

const TARGET_TYPES = Object.values(OperatorTargetType);

// A YYYY-MM-DD form value as the start of that UTC day, or undefined
function dayOf(value: string | undefined): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

const timestamp = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

// "expiresAt: 2027-01-01 · sessionsEnded: 2", for a glance; null values left out
function metadataSummary(metadata: AuditRow["metadata"]): string {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return "";
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" · ");
}

const fieldClasses = "h-11 w-full rounded-xl border-[1.5px] border-line bg-card px-3";

/**
 * The operator audit trail (T-705), newest first, filtered by operator, target type, action and
 * date range. Read-only for every role. A GET form, so a filtered view is a shareable link
 */
export default async function OperatorAuditPage({
  searchParams,
}: {
  searchParams: Promise<AuditSearchParams>;
}) {
  const operator = await requireOperator({ audit: ["read"] });
  const params = await searchParams;
  const filters: AuditFilters = {
    operatorId: params.operator || undefined,
    targetType: TARGET_TYPES.find((type) => type === params.type),
    action: params.action || undefined,
    from: dayOf(params.from),
    to: dayOf(params.to),
  };
  const [result, options] = await Promise.all([
    operatorAuditRepo.search(filters, Number(params.page) || 1),
    operatorAuditRepo.filterOptions(),
  ]);
  const filtered = Object.values(filters).some(Boolean);
  const canOpenStaff = roleHasPermission(operator.role, { staff: ["manage"] });

  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "page") query.set(key, value);
    }
    query.set("page", String(target));
    return `/dashboard/operator/audit?${query}`;
  };

  const targetHref = (row: AuditRow) => {
    const href = auditTargetHref(row);
    return href === "/dashboard/operator/staff" && !canOpenStaff ? null : href;
  };

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">Audit</h1>
      <p className="mt-2 max-w-[640px] text-slate">
        Every change an operator makes, newest first. Times are UTC. Nothing here can be edited or
        deleted.
      </p>

      <form
        aria-label="Filter the audit trail"
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end"
      >
        <div>
          <label htmlFor="operator" className="mb-1.5 block text-sm font-semibold">
            Operator
          </label>
          <select
            id="operator"
            name="operator"
            defaultValue={filters.operatorId ?? ""}
            className={fieldClasses}
          >
            <option value="">Anyone</option>
            {options.operators.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} ({person.email})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="type" className="mb-1.5 block text-sm font-semibold">
            Target
          </label>
          <select
            id="type"
            name="type"
            defaultValue={filters.targetType ?? ""}
            className={fieldClasses}
          >
            <option value="">Any</option>
            {TARGET_TYPES.map((type) => (
              <option key={type} value={type}>
                {type.charAt(0) + type.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="action" className="mb-1.5 block text-sm font-semibold">
            Action
          </label>
          <select
            id="action"
            name="action"
            defaultValue={filters.action ?? ""}
            className={fieldClasses}
          >
            <option value="">Any</option>
            {options.actions.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="from" className="mb-1.5 block text-sm font-semibold">
            From
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={filters.from ? params.from : ""}
            className={fieldClasses}
          />
        </div>
        <div>
          <label htmlFor="to" className="mb-1.5 block text-sm font-semibold">
            To
          </label>
          <input
            id="to"
            name="to"
            type="date"
            defaultValue={filters.to ? params.to : ""}
            className={fieldClasses}
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            Filter
          </button>
          {filtered && (
            <Link
              href="/dashboard/operator/audit"
              className={buttonClasses({ variant: "outline", size: "sm" })}
            >
              Clear
            </Link>
          )}
        </div>
      </form>

      <p className="mt-4 text-[15px] text-slate" role="status">
        {result.total === 0
          ? filtered
            ? "No actions match these filters."
            : "No operator actions yet."
          : `${result.total} ${result.total === 1 ? "action" : "actions"}`}
      </p>

      {result.rows.length > 0 && (
        <div className="mt-2 overflow-x-auto rounded-[20px] bg-card">
          <table className="w-full border-collapse text-left">
            <thead className="font-mono text-xs text-slate">
              <tr className="border-b-[1.5px] border-line">
                <th className="px-3.5 py-3 font-medium">When (UTC)</th>
                <th className="px-3.5 py-3 font-medium">Operator</th>
                <th className="px-3.5 py-3 font-medium">Action</th>
                <th className="px-3.5 py-3 font-medium">Target</th>
                <th className="px-3.5 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => {
                const href = targetHref(row);
                const summary = metadataSummary(row.metadata);
                return (
                  <tr
                    key={row.id}
                    className="border-b-[1.5px] border-line align-top last:border-b-0"
                  >
                    <td className="px-3.5 py-3 whitespace-nowrap text-slate">
                      {timestamp.format(row.createdAt)}
                    </td>
                    <td className="px-3.5 py-3">
                      {row.operator ? (
                        <span className="font-semibold">{row.operator.name}</span>
                      ) : (
                        <span className="text-slate">Deleted account</span>
                      )}
                      <span className="block font-mono text-xs text-slate">{row.role}</span>
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[13px] whitespace-nowrap">
                      {row.action}
                    </td>
                    <td className="px-3.5 py-3">
                      <span className="block text-sm">
                        {row.targetType.charAt(0) + row.targetType.slice(1).toLowerCase()}
                      </span>
                      {href ? (
                        <Link
                          href={href}
                          className="inline-flex min-h-11 items-center font-mono text-xs break-all underline underline-offset-2"
                        >
                          {row.targetId}
                        </Link>
                      ) : (
                        <span className="font-mono text-xs break-all text-slate">
                          {row.targetId}
                        </span>
                      )}
                    </td>
                    <td className="max-w-[360px] px-3.5 py-3 text-sm break-words">
                      {row.note && <p>{row.note}</p>}
                      {summary && <p className="font-mono text-xs text-slate">{summary}</p>}
                      {!row.note && !summary && <span className="text-slate">—</span>}
                    </td>
                  </tr>
                );
              })}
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
