/**
 * Vendor verification documents and review decisions (T-806). Documents are private: they're
 * read here by id together with their vendor's id, so a document is only ever found through
 * the profile it belongs to, and never by /uploads. Every write locks the profile row first
 * (lockVendorProfile), so a decision, a submission and a document change never overlap.
 * Who may do what is the callers' business; this file checks only the state it's given
 */
import "server-only";
import type {
  OperatorAction,
  VendorDocumentKind,
  VendorProfile,
  VendorStatus,
} from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import { lockVendorProfile } from "./vendor.repo";

// A document without its bytes, for lists
export interface DocumentInfo {
  id: string;
  kind: VendorDocumentKind;
  contentType: string;
  size: number;
  createdAt: Date;
  reviewedAt: Date | null;
}

export interface DocumentFile {
  id: string;
  kind: VendorDocumentKind;
  bytes: Buffer;
  contentType: string;
}

// A profile waiting in the operator queue, with its owner and documents
export interface ReviewItem {
  profile: VendorProfile;
  owner: { id: string; name: string; email: string };
  documents: DocumentInfo[];
}

export type DocumentWrite<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "missing" | "status" | "too-many" | "refused" };

const DAY = 24 * 60 * 60 * 1000;

// Lists read the size in the database, without loading the bytes
async function documentInfos(where: { vendorId: string } | { vendorId: { in: string[] } }) {
  const vendorIds = typeof where.vendorId === "string" ? [where.vendorId] : where.vendorId.in;
  if (vendorIds.length === 0) return [];
  return prisma.$queryRaw<(DocumentInfo & { vendorId: string })[]>`
    SELECT "id", "vendorId", "kind"::text AS "kind", "contentType",
           octet_length("bytes")::int AS "size", "createdAt", "reviewedAt"
    FROM "vendor_documents"
    WHERE "vendorId" = ANY(${vendorIds})
    ORDER BY "createdAt" ASC, "id" ASC`;
}

const toInfo = ({
  id,
  kind,
  contentType,
  size,
  createdAt,
  reviewedAt,
}: DocumentInfo): DocumentInfo => ({
  id,
  kind,
  contentType,
  size,
  createdAt,
  reviewedAt,
});

export const vendorDocumentRepo = {
  async list(vendorId: string): Promise<DocumentInfo[]> {
    return (await documentInfos({ vendorId })).map(toInfo);
  },

  // One document with its bytes, only if it belongs to this vendor
  async find(vendorId: string, documentId: string): Promise<DocumentFile | undefined> {
    const document = await prisma.vendorDocument.findFirst({
      where: { id: documentId, vendorId },
      select: { id: true, kind: true, bytes: true, contentType: true },
    });
    return document ?? undefined;
  },

  /**
   * Store a document, if the profile's status is one of `statuses` and it has fewer than
   * `maxDocuments`
   */
  async add(
    vendorId: string,
    document: { kind: VendorDocumentKind; bytes: Buffer; contentType: string },
    { statuses, maxDocuments }: { statuses: readonly VendorStatus[]; maxDocuments: number },
  ): Promise<DocumentWrite<DocumentInfo>> {
    return prisma.$transaction(async (tx): Promise<DocumentWrite<DocumentInfo>> => {
      const status = await lockVendorProfile(tx, vendorId);
      if (!status) return { ok: false, reason: "missing" };
      if (!statuses.includes(status)) return { ok: false, reason: "status" };
      if ((await tx.vendorDocument.count({ where: { vendorId } })) >= maxDocuments) {
        return { ok: false, reason: "too-many" };
      }
      const created = await tx.vendorDocument.create({
        data: { vendorId, ...document },
        select: { id: true, kind: true, contentType: true, createdAt: true, reviewedAt: true },
      });
      return { ok: true, value: { ...created, size: document.bytes.length } };
    });
  },

  // Delete one of the vendor's documents, if the profile's status is one of `statuses`
  async remove(
    vendorId: string,
    documentId: string,
    statuses: readonly VendorStatus[],
  ): Promise<DocumentWrite<null>> {
    return prisma.$transaction(async (tx): Promise<DocumentWrite<null>> => {
      const status = await lockVendorProfile(tx, vendorId);
      if (!status) return { ok: false, reason: "missing" };
      const where = { id: documentId, vendorId };
      if ((await tx.vendorDocument.count({ where })) === 0) return { ok: false, reason: "missing" };
      if (!statuses.includes(status)) return { ok: false, reason: "status" };
      await tx.vendorDocument.deleteMany({ where });
      return { ok: true, value: null };
    });
  },

  /**
   * Send the profile for review: PENDING_REVIEW, submitted now, the last rejection's reason
   * cleared. `check` sees the locked profile and its documents and returns false to refuse
   */
  async submit(
    vendorId: string,
    now: Date,
    check: (profile: VendorProfile, documents: DocumentInfo[]) => boolean,
  ): Promise<DocumentWrite<VendorProfile>> {
    return prisma.$transaction(async (tx): Promise<DocumentWrite<VendorProfile>> => {
      if (!(await lockVendorProfile(tx, vendorId))) return { ok: false, reason: "missing" };
      const profile = await tx.vendorProfile.findUniqueOrThrow({ where: { id: vendorId } });
      const documents = await tx.vendorDocument.findMany({
        where: { vendorId },
        select: { id: true, kind: true, contentType: true, createdAt: true, reviewedAt: true },
      });
      if (
        !check(
          profile,
          documents.map((doc) => ({ ...doc, size: 0 })),
        )
      ) {
        return { ok: false, reason: "refused" };
      }
      const updated = await tx.vendorProfile.update({
        where: { id: vendorId },
        data: { status: "PENDING_REVIEW", submittedAt: now, rejectionReason: null },
      });
      return { ok: true, value: updated };
    });
  },

  // The operator queue: profiles under review, oldest submission first
  async queue(): Promise<ReviewItem[]> {
    const profiles = await prisma.vendorProfile.findMany({
      where: { status: "PENDING_REVIEW" },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ submittedAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
    });
    const documents = await documentInfos({ vendorId: { in: profiles.map(({ id }) => id) } });
    return profiles.map(({ user, ...profile }) => ({
      profile,
      owner: user,
      documents: documents.filter((doc) => doc.vendorId === profile.id).map(toInfo),
    }));
  },

  /**
   * An operator's decision on a profile under review, with its audit row, in one transaction.
   * Approving makes it VERIFIED (by this operator, now); rejecting makes it REJECTED with the
   * reason the vendor sees. Either way, the documents under review are marked reviewed, which
   * starts their 30 days. Undefined unless the profile is still PENDING_REVIEW
   */
  async decide(
    operator: AuditActor,
    vendorId: string,
    decision: { approve: true } | { approve: false; reason: string },
    now: Date,
  ): Promise<{ profile: VendorProfile; action: OperatorAction } | undefined> {
    return prisma.$transaction(async (tx) => {
      if ((await lockVendorProfile(tx, vendorId)) !== "PENDING_REVIEW") return undefined;

      const reviewed = await tx.vendorDocument.findMany({
        where: { vendorId, reviewedAt: null },
        select: { kind: true },
      });
      await tx.vendorDocument.updateMany({
        where: { vendorId, reviewedAt: null },
        data: { reviewedAt: now },
      });
      const profile = await tx.vendorProfile.update({
        where: { id: vendorId },
        data: decision.approve
          ? {
              status: "VERIFIED",
              verifiedAt: now,
              verifiedByUserId: operator.user.id,
              rejectionReason: null,
            }
          : { status: "REJECTED", rejectionReason: decision.reason },
      });
      // What stays after the documents are deleted: which kinds were checked, and the number
      const action = await recordOperatorAction(tx, operator, {
        targetType: "VENDOR",
        targetId: vendorId,
        action: decision.approve ? "vendor.verify" : "vendor.reject",
        note: decision.approve ? undefined : decision.reason,
        metadata: {
          businessName: profile.businessName,
          businessKind: profile.businessKind,
          registrationNumber: profile.registrationNumber,
          documentKinds: [...new Set(reviewed.map(({ kind }) => kind))].sort(),
        },
      });
      return { profile, action };
    });
  },

  // Reviewed documents past their retention period (the queue shows the count)
  async countExpired(now: Date, retentionDays: number): Promise<number> {
    return prisma.vendorDocument.count({
      where: { reviewedAt: { lt: new Date(now.getTime() - retentionDays * DAY) } },
    });
  },

  // Delete them (npm run vendors:purge-documents, until T-904's job runner)
  async deleteExpired(now: Date, retentionDays: number): Promise<number> {
    const { count } = await prisma.vendorDocument.deleteMany({
      where: { reviewedAt: { lt: new Date(now.getTime() - retentionDays * DAY) } },
    });
    return count;
  },
};
