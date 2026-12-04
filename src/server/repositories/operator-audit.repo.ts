/**
 * Reading the operator audit trail (T-705). Read-only: recordOperatorAction() in
 * src/server/operator/audit.ts is the only writer, and nothing deletes rows. A deleted
 * operator's rows stay, with operator null
 */
import "server-only";
import type { OperatorTargetType, Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";

export const AUDIT_PER_PAGE = 10;
const DAY = 24 * 60 * 60 * 1000;

export interface AuditFilters {
  operatorId?: string | undefined;
  targetType?: OperatorTargetType | undefined;
  // Exact, e.g. "user.ban"
  action?: string | undefined;
  // UTC days, inclusive
  from?: Date | undefined;
  to?: Date | undefined;
}

export interface AuditRow {
  id: string;
  createdAt: Date;
  // null once the operator's account is deleted
  operator: { id: string; name: string; email: string } | null;
  role: string;
  targetType: OperatorTargetType;
  targetId: string;
  action: string;
  note: string | null;
  metadata: Prisma.JsonValue;
}

export interface AuditPage {
  rows: AuditRow[];
  total: number;
  page: number;
  pageCount: number;
}

function whereFor({ operatorId, targetType, action, from, to }: AuditFilters) {
  return {
    ...(operatorId ? { operatorId } : {}),
    ...(targetType ? { targetType } : {}),
    ...(action ? { action } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: from } : {}),
            // The whole of the last day
            ...(to ? { lt: new Date(to.getTime() + DAY) } : {}),
          },
        }
      : {}),
  } satisfies Prisma.OperatorActionWhereInput;
}

export const operatorAuditRepo = {
  // Newest first
  async search(filters: AuditFilters, page: number): Promise<AuditPage> {
    const where = whereFor(filters);
    const total = await prisma.operatorAction.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / AUDIT_PER_PAGE));
    const current = Math.min(Math.max(1, page), pageCount);
    const rows = await prisma.operatorAction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (current - 1) * AUDIT_PER_PAGE,
      take: AUDIT_PER_PAGE,
      select: {
        id: true,
        createdAt: true,
        operator: { select: { id: true, name: true, email: true } },
        role: true,
        targetType: true,
        targetId: true,
        action: true,
        note: true,
        metadata: true,
      },
    });
    return { rows, total, page: current, pageCount };
  },

  // What the filters can choose from: everyone who has acted (former staff included) and every
  // action recorded
  async filterOptions(): Promise<{
    operators: { id: string; name: string; email: string }[];
    actions: string[];
  }> {
    const [operators, actions] = await Promise.all([
      prisma.user.findMany({
        where: { operatorActions: { some: {} } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, email: true },
      }),
      prisma.operatorAction.findMany({
        distinct: ["action"],
        orderBy: { action: "asc" },
        select: { action: true },
      }),
    ]);
    return { operators, actions: actions.map((row) => row.action) };
  },
};

// The console page a row's target opens, or null while that kind of target has no page
// (reviews come with T-817)
export function auditTargetHref(
  row: Pick<AuditRow, "targetType" | "targetId" | "action"> & { metadata?: AuditRow["metadata"] },
) {
  switch (row.targetType) {
    case "USER":
      return `/dashboard/operator/users/${row.targetId}`;
    case "STAFF":
      // An invite's id isn't an account: its rows open the Staff page, where invites are listed
      return row.action === "staff.invite" || row.action === "staff.invite.revoke"
        ? "/dashboard/operator/staff"
        : `/dashboard/operator/users/${row.targetId}`;
    case "VENDOR":
      return `/dashboard/operator/vendors/${row.targetId}`;
    case "PLACEMENT":
      // A cancelled placement's row is gone; the page lists what's there, by month (T-809)
      return "/dashboard/operator/placements";
    case "REPORT":
      return `/dashboard/operator/reports?id=${row.targetId}`;
    case "REVIEW": {
      // On the vendor's console page (T-817c), whose id the row's metadata keeps
      const vendorId = (row.metadata as { vendorId?: unknown } | null | undefined)?.vendorId;
      return typeof vendorId === "string"
        ? `/dashboard/operator/vendors/${vendorId}#review-${row.targetId}`
        : null;
    }
    default:
      return null;
  }
}
