/**
 * Reports (T-707): about a listing ("Report this listing") or one of its reviews ("Report this
 * review", T-817d), worked through in the operator queue. Deciding a report (resolve, dismiss,
 * or resolve by hiding the review) writes its audit rows in the same transaction
 */
import "server-only";
import type { Prisma, ReportStatus, ReportTargetType, VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import type { ReportReason, ReviewReportReason } from "@/lib/vendor-reports";
import { setReviewHidden } from "./vendor-review.repo";

export const REPORTS_PAGE_SIZE = 10;

export interface ReportInput {
  target: { type: ReportTargetType; id: string };
  reason: ReportReason | ReviewReportReason;
  details: string;
  reporterEmail: string | null;
  reporterUserId: string | null;
}

// The listing a report is about (a review's vendor, for a review), as it is now; null once
// the listing is deleted
export interface ReportTarget {
  id: string;
  slug: string;
  businessName: string;
  status: VendorStatus;
  ownerId: string;
}

// The review a review report is about (T-817d), as it is now
export interface ReportedReview {
  id: string;
  rating: number;
  text: string;
  authorName: string;
  createdAt: Date;
  hiddenReason: string | null;
}

export interface ReportRow {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  target: ReportTarget | null;
  // For a review report; null for a listing, or once the review is deleted
  review: ReportedReview | null;
  reason: string;
  details: string;
  reporterEmail: string | null;
  status: ReportStatus;
  resolution: string | null;
  decidedAt: Date | null;
  decidedBy: string | null;
  createdAt: Date;
  // NEW reports about the same listing or review, this one included
  openAboutTarget: number;
}

export interface ReportQuery {
  status?: ReportStatus | undefined;
  // One report (the audit trail and staff emails link to it), or every report about a vendor:
  // its listing and its reviews
  id?: string | undefined;
  vendorId?: string | undefined;
  page?: number | undefined;
}

export type Decision = "RESOLVED" | "DISMISSED";

export type DecideResult =
  | {
      ok: true;
      reporterEmail: string | null;
      businessName: string | null;
      targetType: ReportTargetType;
    }
  | { ok: false; reason: "missing" | "decided" | "own" | "not-review" | "review-missing" };

// Every report about a vendor: its listing, and its reviews (T-817d)
async function aboutVendor(vendorId: string): Promise<Prisma.ReportWhereInput> {
  const reviews = await prisma.vendorReview.findMany({ where: { vendorId }, select: { id: true } });
  return {
    OR: [
      { targetType: "VENDOR", targetId: vendorId },
      { targetType: "REVIEW", targetId: { in: reviews.map(({ id }) => id) } },
    ],
  };
}

const key = (type: ReportTargetType, id: string) => `${type}:${id}`;

export const reportRepo = {
  async create(input: ReportInput) {
    return prisma.report.create({
      data: {
        targetType: input.target.type,
        targetId: input.target.id,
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
          ...(query.vendorId ? await aboutVendor(query.vendorId) : {}),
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

    const idsOf = (type: ReportTargetType) =>
      reports.filter((report) => report.targetType === type).map((report) => report.targetId);
    const reviews = await prisma.vendorReview.findMany({
      where: { id: { in: idsOf("REVIEW") } },
      select: {
        id: true,
        vendorId: true,
        rating: true,
        text: true,
        createdAt: true,
        hiddenReason: true,
        author: { select: { name: true } },
      },
    });
    const reviewById = new Map(reviews.map((review) => [review.id, review]));
    const vendorIds = [...new Set([...idsOf("VENDOR"), ...reviews.map((r) => r.vendorId)])];

    const [vendors, open] = await Promise.all([
      prisma.vendorProfile.findMany({
        where: { id: { in: vendorIds } },
        select: { id: true, slug: true, businessName: true, status: true, userId: true },
      }),
      prisma.report.groupBy({
        by: ["targetType", "targetId"],
        where: {
          status: "NEW",
          targetId: { in: [...new Set(reports.map((report) => report.targetId))] },
        },
        _count: { _all: true },
      }),
    ]);
    const vendorById = new Map(vendors.map((vendor) => [vendor.id, vendor]));
    const openByKey = new Map(
      open.map((row) => [key(row.targetType, row.targetId), row._count._all]),
    );

    return {
      total,
      rows: reports.map((report) => {
        const review = report.targetType === "REVIEW" ? reviewById.get(report.targetId) : undefined;
        const vendor = vendorById.get(review ? review.vendorId : report.targetId);
        return {
          id: report.id,
          targetType: report.targetType,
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
          review: review
            ? {
                id: review.id,
                rating: review.rating,
                text: review.text,
                authorName: review.author.name,
                createdAt: review.createdAt,
                hiddenReason: review.hiddenReason,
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
          openAboutTarget: openByKey.get(key(report.targetType, report.targetId)) ?? 0,
        };
      }),
    };
  },

  // NEW reports in all, or about one vendor's listing and reviews
  async countNew(vendorId?: string): Promise<number> {
    return prisma.report.count({
      where: { status: "NEW", ...(vendorId ? await aboutVendor(vendorId) : {}) },
    });
  },

  /**
   * Resolve (acted on it) or dismiss (nothing wrong) a NEW report, with the operator's note,
   * audited as report.resolve / report.dismiss. With `hideReview`, a review report is resolved
   * by hiding the review, the note becoming the reason its author sees (T-817d); a review hidden
   * meanwhile stays as it is. Only a NEW report can be decided, so two operators can't both
   * decide it. Nobody decides a report about their own business
   */
  async decide(
    operator: AuditActor,
    reportId: string,
    decision: Decision,
    resolution: string,
    hideReview = false,
  ): Promise<DecideResult> {
    return prisma.$transaction(async (tx) => {
      const report = await tx.report.findUnique({ where: { id: reportId } });
      if (!report) return { ok: false, reason: "missing" };
      if (hideReview && (report.targetType !== "REVIEW" || decision !== "RESOLVED")) {
        return { ok: false, reason: "not-review" };
      }
      const vendorId =
        report.targetType === "REVIEW"
          ? (
              await tx.vendorReview.findUnique({
                where: { id: report.targetId },
                select: { vendorId: true },
              })
            )?.vendorId
          : report.targetId;
      const vendor = vendorId
        ? await tx.vendorProfile.findUnique({
            where: { id: vendorId },
            select: { userId: true, businessName: true },
          })
        : null;
      if (vendor?.userId === operator.user.id) return { ok: false, reason: "own" };
      // Checked before any write: returning inside the transaction doesn't undo one
      if (hideReview && !vendorId) return { ok: false, reason: "review-missing" };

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

      // Already hidden (by someone else meanwhile) leaves it as it is; the report still resolves
      if (hideReview) await setReviewHidden(tx, operator, report.targetId, { reason: resolution });

      await recordOperatorAction(tx, operator, {
        targetType: "REPORT",
        targetId: reportId,
        action: decision === "RESOLVED" ? "report.resolve" : "report.dismiss",
        note: resolution,
        metadata: {
          about: { type: report.targetType, id: report.targetId },
          reason: report.reason,
          ...(hideReview ? { hidReview: true } : {}),
        },
      });
      return {
        ok: true,
        reporterEmail: report.reporterEmail,
        businessName: vendor?.businessName ?? null,
        targetType: report.targetType,
      };
    });
  },
};
