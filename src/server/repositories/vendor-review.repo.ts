/**
 * Vendor reviews (T-817). What the public sees leaves out hidden reviews; "verified" is worked
 * out on every read (an ACCEPTED link on an event that has passed), so a link answered or an
 * event moved later changes the label without touching the review
 */
import "server-only";
import { Prisma, type EventType, type VendorReview } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { RatingSummary } from "@/lib/vendor-reviews";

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

// A vendor's visible reviews in some order, as the public sees them
const visibleReviews = (vendorId: string, now: Date, orderBy: Prisma.Sql, limit: number) =>
  prisma.$queryRaw<PublicReview[]>`
    SELECT r."id", r."rating", r."text", r."eventDate", r."eventType", r."vendorReply",
      r."vendorRepliedAt", r."createdAt", u."name" AS "authorName",
      ${verifiedSql(now)} AS verified
    FROM "vendor_reviews" r
    JOIN "users" u ON u."id" = r."authorUserId"
    LEFT JOIN "event_vendors" ev ON ev."id" = r."eventVendorId"
    LEFT JOIN "events" e ON e."id" = ev."eventId"
    WHERE r."vendorId" = ${vendorId} AND r."hiddenAt" IS NULL
    ORDER BY ${orderBy}
    LIMIT ${limit}`;

// The vendor's reviews dashboard lists at most this many
export const OWNER_REVIEWS_MAX = 500;

export type ReplyResult =
  | { ok: true; review: { id: string; authorEmail: string; authorName: string } }
  | { ok: false; reason: "missing" | "replied" };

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

  // A vendor's visible reviews: verified bookings first, then the newest
  async listForVendor(vendorId: string, limit: number, now = new Date()): Promise<PublicReview[]> {
    return visibleReviews(
      vendorId,
      now,
      Prisma.sql`verified DESC, r."createdAt" DESC, r."id"`,
      limit,
    );
  },

  // The vendor's own list (T-817b): the ones waiting for a reply first, then the newest
  async listForOwner(vendorId: string, now = new Date()): Promise<PublicReview[]> {
    return visibleReviews(
      vendorId,
      now,
      Prisma.sql`(r."vendorReply" IS NULL) DESC, r."createdAt" DESC, r."id"`,
      OWNER_REVIEWS_MAX,
    );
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
