/**
 * Listing reports (T-707): stored by "Report this listing", worked through in the operator
 * queue. Deciding a report (resolve or dismiss) writes its audit row in the same transaction
 */
import "server-only";
import type { Prisma, ReportStatus, VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import type { ReportReason } from "@/lib/vendor-reports";

export const REPORTS_PAGE_SIZE = 10;

export interface ReportInput {
  vendorId: string;
  reason: ReportReason;
  details: string;
  reporterEmail: string | null;
  reporterUserId: string | null;
}

// The listing a report is about, as it is now; null once the listing is deleted
export interface ReportTarget {
  id: string;
  slug: string;
  businessName: string;
  status: VendorStatus;
  ownerId: string;
}

export interface ReportRow {
  id: string;
  targetId: string;
  target: ReportTarget | null;
  reason: string;
  details: string;
  reporterEmail: string | null;
  status: ReportStatus;
  resolution: string | null;
  decidedAt: Date | null;
  decidedBy: string | null;
  createdAt: Date;
  // NEW reports about the same listing, this one included
  openAboutTarget: number;
}

export interface ReportQuery {
  status?: ReportStatus | undefined;
  // One report (the audit trail and staff emails link to it), or every report about a listing
  id?: string | undefined;
  targetId?: string | undefined;
  page?: number | undefined;
}

export type Decision = "RESOLVED" | "DISMISSED";

export type DecideResult =
  | {
      ok: true;
      reporterEmail: string | null;
      businessName: string | null;
    }
  | { ok: false; reason: "missing" | "decided" | "own" };

export const reportRepo = {
  async create(input: ReportInput) {
    return prisma.report.create({
      data: {
        targetType: "VENDOR",
        targetId: input.vendorId,
        reason: input.reason,
        details: input.details,
        reporterEmail: input.reporterEmail?.toLowerCase() ?? null,
        reporterUserId: input.reporterUserId,
      },
    });
  },

  // NEW reports oldest first (the queue); decided ones newest decision first
  async list(query: ReportQuery): Promise<{ rows: ReportRow[]; total: number }> {
    const page = Math.max(1, Math.floor(query.page ?? 1));
    const where: Prisma.ReportWhereInput = query.id
      ? { id: query.id }
      : {
          ...(query.status ? { status: query.status } : {}),
          ...(query.targetId ? { targetType: "VENDOR", targetId: query.targetId } : {}),
        };
    const orderBy: Prisma.ReportOrderByWithRelationInput[] =
      query.status === "NEW"
        ? [{ createdAt: "asc" }]
        : [{ decidedAt: "desc" }, { createdAt: "desc" }];

    const [reports, total] = await Promise.all([
      prisma.report.findMany({
        where,
        orderBy,
        skip: (page - 1) * REPORTS_PAGE_SIZE,
        take: REPORTS_PAGE_SIZE,
        include: { decidedBy: { select: { email: true } } },
      }),
      prisma.report.count({ where }),
    ]);

    const targetIds = [...new Set(reports.map((report) => report.targetId))];
    const [vendors, open] = await Promise.all([
      prisma.vendorProfile.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, slug: true, businessName: true, status: true, userId: true },
      }),
      prisma.report.groupBy({
        by: ["targetId"],
        where: { targetType: "VENDOR", targetId: { in: targetIds }, status: "NEW" },
        _count: { _all: true },
      }),
    ]);
    const vendorById = new Map(vendors.map((vendor) => [vendor.id, vendor]));
    const openById = new Map(open.map((row) => [row.targetId, row._count._all]));

    return {
      total,
      rows: reports.map((report) => {
        const vendor = vendorById.get(report.targetId);
        return {
          id: report.id,
          targetId: report.targetId,
          target: vendor
            ? {
                id: vendor.id,
                slug: vendor.slug,
                businessName: vendor.businessName,
                status: vendor.status,
                ownerId: vendor.userId,
              }
            : null,
          reason: report.reason,
          details: report.details,
          reporterEmail: report.reporterEmail,
          status: report.status,
          resolution: report.resolution,
          decidedAt: report.decidedAt,
          decidedBy: report.decidedBy?.email ?? null,
          createdAt: report.createdAt,
          openAboutTarget: openById.get(report.targetId) ?? 0,
        };
      }),
    };
  },

  async countNew(targetId?: string): Promise<number> {
    return prisma.report.count({
      where: { status: "NEW", ...(targetId ? { targetType: "VENDOR", targetId } : {}) },
    });
  },

  /**
   * Resolve (acted on it) or dismiss (nothing wrong) a NEW report, with the operator's note,
   * audited as report.resolve / report.dismiss. Only a NEW report can be decided, so two
   * operators can't both decide it. Nobody decides a report about their own business
   */
  async decide(
    operator: AuditActor,
    reportId: string,
    decision: Decision,
    resolution: string,
  ): Promise<DecideResult> {
    return prisma.$transaction(async (tx) => {
      const report = await tx.report.findUnique({ where: { id: reportId } });
      if (!report) return { ok: false, reason: "missing" };
      const vendor = await tx.vendorProfile.findUnique({
        where: { id: report.targetId },
        select: { userId: true, businessName: true },
      });
      if (vendor?.userId === operator.user.id) return { ok: false, reason: "own" };

      const { count } = await tx.report.updateMany({
        where: { id: reportId, status: "NEW" },
        data: {
          status: decision,
          resolution,
          decidedAt: new Date(),
          decidedByUserId: operator.user.id,
        },
      });
      if (count === 0) return { ok: false, reason: "decided" };

      await recordOperatorAction(tx, operator, {
        targetType: "REPORT",
        targetId: reportId,
        action: decision === "RESOLVED" ? "report.resolve" : "report.dismiss",
        note: resolution,
        metadata: {
          about: { type: report.targetType, id: report.targetId },
          reason: report.reason,
        },
      });
      return {
        ok: true,
        reporterEmail: report.reporterEmail,
        businessName: vendor?.businessName ?? null,
      };
    });
  },
};
