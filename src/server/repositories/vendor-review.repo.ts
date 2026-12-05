/**
 * Vendor reviews (T-817). What the public sees leaves out hidden reviews (their authors still
 * see their own, T-817c); "verified" is worked out on every read (an ACCEPTED link on an event
 * that has passed), so a link answered or an event moved later changes the label without
 * touching the review. Hiding and unhiding write their audit row in the same transaction
 */
import "server-only";
import { Prisma, type EventType, type VendorReview } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import { newAccountReviewIds, type FlagCandidate, type RatingSummary } from "@/lib/vendor-reviews";

export type { VendorReview };

export interface PublicReview {
  id: string;
  rating: number;
  text: string;
  eventDate: Date | null;
  eventType: EventType | null;
  vendorReply: string | null;
  vendorRepliedAt: Date | null;
  createdAt: Date;
  authorName: string;
  verified: boolean;
  // Hidden by an operator (T-817c): only the author's own, and the vendor's and operators' lists
  hidden: boolean;
  hiddenReason: string | null;
}

// A review in the console (T-817c): who wrote it, and whether the new-accounts flag marks it
export interface OperatorReview extends PublicReview {
  authorUserId: string;
  authorEmail: string;
  authorCreatedAt: Date;
  hiddenAt: Date | null;
  newAccount: boolean;
}

// One of the author's Attendly events this vendor worked, past and not reviewed yet
export interface ReviewableEvent {
  eventVendorId: string;
  title: string;
  date: Date;
  timezone: string;
  type: EventType;
}

export interface ReviewCreate {
  vendorId: string;
  authorUserId: string;
  eventVendorId: string | null;
  rating: number;
  text: string;
  eventDate: Date | null;
  eventType: EventType | null;
}

// An Attendly booking counts once the vendor accepted it and the event has happened
const verifiedSql = (now: Date) =>
  Prisma.sql`(ev."status" = 'ACCEPTED' AND e."date" < ${now}) IS TRUE`;

// Which hidden reviews a list includes: none (the public), one author's own, or all of them
type HiddenShown = { kind: "none" } | { kind: "author"; userId: string } | { kind: "all" };

const hiddenWhere = (shown: HiddenShown) => {
  switch (shown.kind) {
    case "none":
      return Prisma.sql`r."hiddenAt" IS NULL`;
    case "author":
      return Prisma.sql`(r."hiddenAt" IS NULL OR r."authorUserId" = ${shown.userId})`;
    case "all":
      return Prisma.sql`TRUE`;
  }
};

// A vendor's reviews in some order, with the hidden ones `shown` lets through
const reviewRows = <Row extends PublicReview>(
  vendorId: string,
  now: Date,
  shown: HiddenShown,
  orderBy: Prisma.Sql,
  limit: number,
) =>
  prisma.$queryRaw<Row[]>`
    SELECT r."id", r."rating", r."text", r."eventDate", r."eventType", r."vendorReply",
      r."vendorRepliedAt", r."createdAt", u."name" AS "authorName",
      ${verifiedSql(now)} AS verified,
      r."hiddenAt" IS NOT NULL AS hidden, r."hiddenReason", r."hiddenAt",
      r."authorUserId", u."email" AS "authorEmail", u."createdAt" AS "authorCreatedAt"
    FROM "vendor_reviews" r
    JOIN "users" u ON u."id" = r."authorUserId"
    LEFT JOIN "event_vendors" ev ON ev."id" = r."eventVendorId"
    LEFT JOIN "events" e ON e."id" = ev."eventId"
    WHERE r."vendorId" = ${vendorId} AND ${hiddenWhere(shown)}
    ORDER BY ${orderBy}
    LIMIT ${limit}`;

// Only what a review card shows, so an author's email never reaches a public page
const toPublic = ({
  id,
  rating,
  text,
  eventDate,
  eventType,
  vendorReply,
  vendorRepliedAt,
  createdAt,
  authorName,
  verified,
  hidden,
  hiddenReason,
}: PublicReview): PublicReview => ({
  id,
  rating,
  text,
  eventDate,
  eventType,
  vendorReply,
  vendorRepliedAt,
  createdAt,
  authorName,
  verified,
  hidden,
  hiddenReason,
});

// The console's list of one vendor's reviews is at most this long
export const OPERATOR_REVIEWS_MAX = 200;

export type ModerateResult =
  | { ok: true; vendorId: string }
  | { ok: false; reason: "missing" | "already" | "own" };

// The vendor's reviews dashboard lists at most this many
export const OWNER_REVIEWS_MAX = 500;

export type ReplyResult =
  | { ok: true; review: { id: string; authorEmail: string; authorName: string } }
  | { ok: false; reason: "missing" | "replied" };

/**
 * Hide a visible review with a reason its author sees, or show a hidden one again (T-817c),
 * audited as review.hide / review.unhide, inside the caller's transaction (the reports queue
 * resolves a report with it, T-817d). Nobody moderates reviews of their own business
 */
export async function setReviewHidden(
  tx: Prisma.TransactionClient,
  operator: AuditActor,
  id: string,
  hide: { reason: string } | null,
  now = new Date(),
): Promise<ModerateResult> {
  const review = await tx.vendorReview.findUnique({
    where: { id },
    select: { vendorId: true, authorUserId: true, vendor: { select: { userId: true } } },
  });
  if (!review) return { ok: false, reason: "missing" };
  if (review.vendor.userId === operator.user.id) return { ok: false, reason: "own" };

  const { count } = await tx.vendorReview.updateMany({
    where: { id, hiddenAt: hide ? null : { not: null } },
    data: hide
      ? { hiddenAt: now, hiddenReason: hide.reason }
      : { hiddenAt: null, hiddenReason: null },
  });
  if (count === 0) return { ok: false, reason: "already" };

  await recordOperatorAction(tx, operator, {
    targetType: "REVIEW",
    targetId: id,
    action: hide ? "review.hide" : "review.unhide",
    note: hide?.reason,
    metadata: { vendorId: review.vendorId, authorUserId: review.authorUserId },
  });
  return { ok: true, vendorId: review.vendorId };
}

export const vendorReviewRepo = {
  // Each vendor's average, count and verified count, for those with any visible review
  async summaries(vendorIds: string[], now = new Date()): Promise<Map<string, RatingSummary>> {
    if (vendorIds.length === 0) return new Map();
    const rows = await prisma.$queryRaw<
      { vendorId: string; average: number; count: bigint; verified: bigint }[]
    >`
      SELECT r."vendorId", AVG(r."rating")::float8 AS average, COUNT(*) AS count,
        COUNT(*) FILTER (WHERE ${verifiedSql(now)}) AS verified
      FROM "vendor_reviews" r
      LEFT JOIN "event_vendors" ev ON ev."id" = r."eventVendorId"
      LEFT JOIN "events" e ON e."id" = ev."eventId"
      WHERE r."vendorId" = ANY(${vendorIds}::text[]) AND r."hiddenAt" IS NULL
      GROUP BY r."vendorId"`;
    return new Map(
      rows.map(({ vendorId, average, count, verified }) => [
        vendorId,
        { average, count: Number(count), verified: Number(verified) },
      ]),
    );
  },

  /**
   * A vendor's visible reviews: verified bookings first, then the newest. With `viewerId`, that
   * person's own hidden reviews too, so they see what happened to theirs (T-817c)
   */
  async listForVendor(
    vendorId: string,
    limit: number,
    now = new Date(),
    viewerId?: string,
  ): Promise<PublicReview[]> {
    const rows = await reviewRows(
      vendorId,
      now,
      viewerId ? { kind: "author", userId: viewerId } : { kind: "none" },
      Prisma.sql`verified DESC, r."createdAt" DESC, r."id"`,
      limit,
    );
    return rows.map(toPublic);
  },

  // The vendor's own list (T-817b): the ones waiting for a reply first, then the newest; hidden
  // ones last, marked (T-817c)
  async listForOwner(vendorId: string, now = new Date()): Promise<PublicReview[]> {
    const rows = await reviewRows(
      vendorId,
      now,
      { kind: "all" },
      Prisma.sql`hidden ASC, (r."vendorReply" IS NULL) DESC, r."createdAt" DESC, r."id"`,
      OWNER_REVIEWS_MAX,
    );
    return rows.map(toPublic);
  },

  // Every review of the vendor for the console (T-817c), newest first, flagged ones marked
  async listForOperator(vendorId: string, now = new Date()): Promise<OperatorReview[]> {
    const rows = await reviewRows<Omit<OperatorReview, "newAccount">>(
      vendorId,
      now,
      { kind: "all" },
      Prisma.sql`r."createdAt" DESC, r."id"`,
      OPERATOR_REVIEWS_MAX,
    );
    const flagged = newAccountReviewIds(rows);
    return rows.map((row) => ({ ...row, newAccount: flagged.has(row.id) }));
  },

  // The vendor's reviews written since `since`, with their authors' sign-up times (T-817c)
  async flagCandidates(vendorId: string, since: Date): Promise<FlagCandidate[]> {
    const rows = await prisma.vendorReview.findMany({
      where: { vendorId, createdAt: { gte: since } },
      select: { id: true, createdAt: true, author: { select: { createdAt: true } } },
    });
    return rows.map(({ id, createdAt, author }) => ({
      id,
      createdAt,
      authorCreatedAt: author.createdAt,
    }));
  },

  // One of the vendor's reviews the public sees, with its author's name (reporting, T-817d)
  async findVisible(
    vendorId: string,
    id: string,
  ): Promise<{ id: string; authorName: string } | undefined> {
    const review = await prisma.vendorReview.findFirst({
      where: { id, vendorId, hiddenAt: null },
      select: { id: true, author: { select: { name: true } } },
    });
    return review ? { id: review.id, authorName: review.author.name } : undefined;
  },

  // setReviewHidden() in a transaction of its own (the console's vendor page, T-817c)
  async setHidden(
    operator: AuditActor,
    id: string,
    hide: { reason: string } | null,
    now = new Date(),
  ): Promise<ModerateResult> {
    return prisma.$transaction((tx) => setReviewHidden(tx, operator, id, hide, now));
  },

  /**
   * The vendor's one reply to a visible review of theirs (T-817b). Conditional on there being no
   * reply yet, so two tabs can't both reply. Another vendor's or a hidden review is "missing"
   */
  async reply(vendorId: string, id: string, reply: string, now = new Date()): Promise<ReplyResult> {
    const { count } = await prisma.vendorReview.updateMany({
      where: { id, vendorId, hiddenAt: null, vendorReply: null },
      data: { vendorReply: reply, vendorRepliedAt: now },
    });
    const review = await prisma.vendorReview.findFirst({
      where: { id, vendorId, hiddenAt: null },
      select: { id: true, author: { select: { email: true, name: true } } },
    });
    if (!review) return { ok: false, reason: "missing" };
    if (count === 0) return { ok: false, reason: "replied" };
    return {
      ok: true,
      review: { id: review.id, authorEmail: review.author.email, authorName: review.author.name },
    };
  },

  /**
   * The author's events this vendor accepted, which have passed and that the author hasn't
   * reviewed the vendor for yet: the events a review can be a verified booking for
   */
  async reviewableEvents(
    authorUserId: string,
    vendorId: string,
    now = new Date(),
  ): Promise<ReviewableEvent[]> {
    const links = await prisma.eventVendor.findMany({
      where: {
        vendorId,
        status: "ACCEPTED",
        event: { ownerId: authorUserId, date: { lt: now } },
        reviews: { none: { authorUserId } },
      },
      select: {
        id: true,
        event: { select: { title: true, date: true, timezone: true, type: true } },
      },
      orderBy: { event: { date: "desc" } },
    });
    return links.map(({ id, event }) => ({ eventVendorId: id, ...event }));
  },

  async hasGeneralReview(authorUserId: string, vendorId: string): Promise<boolean> {
    const review = await prisma.vendorReview.findFirst({
      where: { authorUserId, vendorId, eventVendorId: null },
      select: { id: true },
    });
    return review !== null;
  },

  /**
   * Saves the review, or "duplicate" when the author already reviewed the vendor in general or
   * for this event. The general check runs under a lock on (vendor, author), so two requests at
   * once can't both pass it
   */
  async create(input: ReviewCreate): Promise<VendorReview | "duplicate"> {
    try {
      return await prisma.$transaction(async (tx) => {
        const key = `vendor-review:${input.vendorId}:${input.authorUserId}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
        if (input.eventVendorId === null) {
          const existing = await tx.vendorReview.findFirst({
            where: {
              vendorId: input.vendorId,
              authorUserId: input.authorUserId,
              eventVendorId: null,
            },
            select: { id: true },
          });
          if (existing) return "duplicate" as const;
        }
        return tx.vendorReview.create({ data: input });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return "duplicate";
      }
      throw error;
    }
  },
};
