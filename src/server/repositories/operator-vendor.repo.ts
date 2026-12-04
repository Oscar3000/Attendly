/**
 * Vendor moderation for the operator console (T-813): every profile whatever its status, and
 * the three moderation moves, each audited in the transaction that makes it (recordOperatorAction)
 * and taken under the profile's lock (lockVendorProfile), so a vendor's own change can't slip
 * between the check and the write
 *
 * Status moves (docs/decisions/vendors.md):
 * - suspend: any status but DRAFT -> SUSPENDED, with a reason the vendor sees; their placements
 *   end with it (T-814a): running ones end now, upcoming ones are removed. Refunds happen at
 *   the bank or provider, noted in the audit log
 * - reinstate: SUSPENDED -> VERIFIED, or DRAFT for a profile that was never verified (so a
 *   suspension can't skip verification)
 * - revoke: VERIFIED or PUBLISHED -> PENDING_REVIEW (back in the verification queue)
 */
import "server-only";
import type { Prisma, VendorProfile, VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import { lockVendorProfile } from "./vendor.repo";

export const OPERATOR_VENDORS_PER_PAGE = 10;

export interface OperatorVendorRow {
  id: string;
  slug: string;
  businessName: string;
  status: VendorStatus;
  country: string;
  region: string;
  createdAt: Date;
  ownerEmail: string;
  inquiries: number;
}

export interface OperatorVendorDetail extends OperatorVendorRow {
  profile: VendorProfile;
  ownerId: string;
  ownerName: string;
  images: number;
  activePlacements: number;
}

export type ModerationResult =
  | { ok: true; profile: VendorProfile }
  | { ok: false; reason: "missing" | "status" | "own" };

export const SUSPENDABLE: readonly VendorStatus[] = [
  "PENDING_REVIEW",
  "VERIFIED",
  "PUBLISHED",
  "REJECTED",
];
export const REVOCABLE: readonly VendorStatus[] = ["VERIFIED", "PUBLISHED"];

const rowSelect = {
  id: true,
  slug: true,
  businessName: true,
  status: true,
  country: true,
  region: true,
  createdAt: true,
  user: { select: { email: true } },
  _count: { select: { inquiries: true } },
} satisfies Prisma.VendorProfileSelect;

type Row = Prisma.VendorProfileGetPayload<{ select: typeof rowSelect }>;

const toRow = ({ user, _count, ...row }: Row): OperatorVendorRow => ({
  ...row,
  ownerEmail: user.email,
  inquiries: _count.inquiries,
});

// One moderation move: the status check and the write under the lock, and the audit row
async function moderate(
  operator: AuditActor,
  id: string,
  allowed: readonly VendorStatus[],
  action: `vendor.${string}`,
  change: (from: VendorStatus) => Prisma.VendorProfileUpdateInput,
  note?: string,
  // More to change under the same lock; what it returns goes in the audit metadata
  alsoChange?: (tx: Prisma.TransactionClient) => Promise<Prisma.InputJsonObject>,
): Promise<ModerationResult> {
  return prisma.$transaction(async (tx): Promise<ModerationResult> => {
    const status = await lockVendorProfile(tx, id);
    if (!status) return { ok: false, reason: "missing" };
    if (!allowed.includes(status)) return { ok: false, reason: "status" };
    // An operator never moderates their own business: another operator must
    const owner = await tx.vendorProfile.findUniqueOrThrow({
      where: { id },
      select: { userId: true },
    });
    if (owner.userId === operator.user.id) return { ok: false, reason: "own" };
    const profile = await tx.vendorProfile.update({ where: { id }, data: change(status) });
    const extra = alsoChange ? await alsoChange(tx) : {};
    await recordOperatorAction(tx, operator, {
      targetType: "VENDOR",
      targetId: id,
      action,
      note,
      metadata: {
        businessName: profile.businessName,
        slug: profile.slug,
        from: status,
        to: profile.status,
        ...extra,
      },
    });
    return { ok: true, profile };
  });
}

/**
 * End every placement the vendor has from `now` on: running ones end now (their rows stay,
 * dated), upcoming ones are deleted. Returns what changed, paid months listed so the refund
 * can be worked out from the audit row
 */
async function endPlacements(
  tx: Prisma.TransactionClient,
  vendorId: string,
  now: Date,
): Promise<Prisma.InputJsonObject> {
  const placements = await tx.vendorPlacement.findMany({
    where: { vendorId, endsAt: { gt: now } },
    select: {
      id: true,
      category: true,
      startsAt: true,
      endsAt: true,
      source: true,
      paymentRef: true,
      amountPaid: true,
      currency: true,
    },
    orderBy: { startsAt: "asc" },
  });
  if (placements.length === 0) return {};
  const running = placements.filter(({ startsAt }) => startsAt <= now);
  const upcoming = placements.filter(({ startsAt }) => startsAt > now);
  if (running.length > 0) {
    await tx.vendorPlacement.updateMany({
      where: { id: { in: running.map(({ id }) => id) } },
      data: { endsAt: now },
    });
  }
  if (upcoming.length > 0) {
    await tx.vendorPlacement.deleteMany({ where: { id: { in: upcoming.map(({ id }) => id) } } });
  }
  return {
    placementsEnded: placements.map((placement) => ({
      id: placement.id,
      category: placement.category,
      source: placement.source,
      startsAt: placement.startsAt.toISOString(),
      endsAt: placement.endsAt.toISOString(),
      outcome: placement.startsAt <= now ? "ended" : "cancelled",
      ...(placement.source === "PAID"
        ? {
            paymentRef: placement.paymentRef,
            amountPaid: placement.amountPaid,
            currency: placement.currency,
          }
        : {}),
    })),
  };
}

export const operatorVendorRepo = {
  // Newest first; `q` matches the business name, page address or owner's email
  async search({
    q,
    status,
    page,
  }: {
    q?: string | undefined;
    status?: VendorStatus | undefined;
    page: number;
  }): Promise<{ vendors: OperatorVendorRow[]; total: number; page: number; pageCount: number }> {
    const term = q?.trim();
    const where: Prisma.VendorProfileWhereInput = {
      ...(status ? { status } : {}),
      ...(term
        ? {
            OR: [
              { businessName: { contains: term, mode: "insensitive" } },
              { slug: { contains: term.toLowerCase() } },
              { user: { email: { contains: term, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const total = await prisma.vendorProfile.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / OPERATOR_VENDORS_PER_PAGE));
    const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
    const rows = await prisma.vendorProfile.findMany({
      where,
      select: rowSelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (current - 1) * OPERATOR_VENDORS_PER_PAGE,
      take: OPERATOR_VENDORS_PER_PAGE,
    });
    return { vendors: rows.map(toRow), total, page: current, pageCount };
  },

  async findById(id: string, now = new Date()): Promise<OperatorVendorDetail | undefined> {
    const profile = await prisma.vendorProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        _count: {
          select: {
            inquiries: true,
            images: true,
            placements: { where: { startsAt: { lte: now }, endsAt: { gt: now } } },
          },
        },
      },
    });
    if (!profile) return undefined;
    const { user, _count, ...row } = profile;
    return {
      profile: row,
      id: row.id,
      slug: row.slug,
      businessName: row.businessName,
      status: row.status,
      country: row.country,
      region: row.region,
      createdAt: row.createdAt,
      ownerId: user.id,
      ownerName: user.name,
      ownerEmail: user.email,
      inquiries: _count.inquiries,
      images: _count.images,
      activePlacements: _count.placements,
    };
  },

  // Off the directory and the homepage at once, placements ended; the reason is shown to the
  // vendor
  async suspend(operator: AuditActor, id: string, reason: string, now = new Date()) {
    return moderate(
      operator,
      id,
      SUSPENDABLE,
      "vendor.suspend",
      () => ({ status: "SUSPENDED", suspensionReason: reason, publishedAt: null }),
      reason,
      (tx) => endPlacements(tx, id, now),
    );
  },

  async reinstate(operator: AuditActor, id: string, note?: string) {
    const verified = (
      await prisma.vendorProfile.findUnique({ where: { id }, select: { verifiedAt: true } })
    )?.verifiedAt;
    return moderate(
      operator,
      id,
      ["SUSPENDED"],
      "vendor.reinstate",
      () => ({ status: verified ? "VERIFIED" : "DRAFT", suspensionReason: null }),
      note,
    );
  },

  // Back in the verification queue, off the directory until verified again
  async revoke(operator: AuditActor, id: string, reason: string, now = new Date()) {
    return moderate(
      operator,
      id,
      REVOCABLE,
      "vendor.revoke",
      () => ({ status: "PENDING_REVIEW", submittedAt: now, publishedAt: null }),
      reason,
    );
  },
};
