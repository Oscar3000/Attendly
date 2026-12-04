/**
 * Vendor inquiries (T-811). Vendor-side functions take the vendor's id and only touch that
 * vendor's inquiries: another vendor's behaves like a missing one
 */
import "server-only";
import { Prisma, type VendorInquiry, type VendorInquiryStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { BookingInput } from "./vendor-booking.repo";

export type { VendorInquiry, VendorInquiryStatus };

export const INQUIRIES_PER_PAGE = 10;

export interface InquiryCreate {
  vendorId: string;
  eventId: string | null;
  fromUserId: string | null;
  name: string;
  email: string;
  phone: string | null;
  eventDate: Date | null;
  venue: string | null;
  guests: number | null;
  message: string;
}

export type InquiryWithBooking = VendorInquiry & { booking: { id: string } | null };

const isNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";

export interface OwnEventOption {
  id: string;
  title: string;
  date: Date;
  timezone: string;
  venueName: string | null;
  // Invited and not declined: each invitation and its plus-ones
  guests: number;
}

export const vendorInquiryRepo = {
  /**
   * The sender's own events from `from` on, for the form's picker: title, date, venue and how
   * many are expected. Never who: the guest list stays the host's
   */
  async eventOptions(ownerId: string, from: Date): Promise<OwnEventOption[]> {
    const events = await prisma.event.findMany({
      where: { ownerId, date: { gte: from } },
      select: {
        id: true,
        title: true,
        date: true,
        timezone: true,
        venueName: true,
        invitations: {
          where: { status: { notIn: ["DECLINED", "RESCINDED"] } },
          select: { plusOne: true },
        },
      },
      orderBy: { date: "asc" },
    });
    return events.map(({ invitations, ...event }) => ({
      ...event,
      guests: invitations.reduce((sum, { plusOne }) => sum + 1 + plusOne, 0),
    }));
  },

  // The event's title, only when it's this account's
  async ownedEventTitle(ownerId: string, eventId: string): Promise<string | undefined> {
    return (
      (await prisma.event.findFirst({ where: { id: eventId, ownerId }, select: { title: true } }))
        ?.title ?? undefined
    );
  },

  async create(input: InquiryCreate): Promise<VendorInquiry> {
    return prisma.vendorInquiry.create({ data: input });
  },

  // Newest first, 10 a page; `status` undefined lists all
  async list(
    vendorId: string,
    status: VendorInquiryStatus | undefined,
    page: number,
  ): Promise<{ inquiries: InquiryWithBooking[]; total: number; page: number; pageCount: number }> {
    const where = { vendorId, ...(status ? { status } : {}) };
    const total = await prisma.vendorInquiry.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / INQUIRIES_PER_PAGE));
    const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
    const inquiries = await prisma.vendorInquiry.findMany({
      where,
      include: { booking: { select: { id: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (current - 1) * INQUIRIES_PER_PAGE,
      take: INQUIRIES_PER_PAGE,
    });
    return { inquiries, total, page: current, pageCount };
  },

  async counts(vendorId: string): Promise<Record<VendorInquiryStatus, number>> {
    const rows = await prisma.vendorInquiry.groupBy({
      by: ["status"],
      where: { vendorId },
      _count: { _all: true },
    });
    const counts: Record<VendorInquiryStatus, number> = { NEW: 0, REPLIED: 0, ARCHIVED: 0 };
    for (const row of rows) counts[row.status] = row._count._all;
    return counts;
  },

  // Inquiries received since `since` (the promote page's numbers, T-814a)
  async countSince(vendorId: string, since: Date): Promise<number> {
    return prisma.vendorInquiry.count({ where: { vendorId, createdAt: { gte: since } } });
  },

  async find(vendorId: string, id: string): Promise<InquiryWithBooking | undefined> {
    return (
      (await prisma.vendorInquiry.findFirst({
        where: { id, vendorId },
        include: { booking: { select: { id: true } } },
      })) ?? undefined
    );
  },

  async setStatus(
    vendorId: string,
    id: string,
    status: VendorInquiryStatus,
  ): Promise<VendorInquiry | undefined> {
    try {
      return await prisma.vendorInquiry.update({ where: { id, vendorId }, data: { status } });
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
  },

  /**
   * The inquiry's calendar booking, made once: a second call returns the first booking's id.
   * Undefined when the inquiry isn't this vendor's
   */
  async addBooking(
    vendorId: string,
    id: string,
    booking: BookingInput,
  ): Promise<{ bookingId: string; created: boolean } | undefined> {
    const inquiry = await prisma.vendorInquiry.findFirst({
      where: { id, vendorId },
      select: { id: true, booking: { select: { id: true } } },
    });
    if (!inquiry) return undefined;
    if (inquiry.booking) return { bookingId: inquiry.booking.id, created: false };
    try {
      const created = await prisma.vendorBooking.create({
        data: { vendorId, inquiryId: inquiry.id, ...booking },
        select: { id: true },
      });
      return { bookingId: created.id, created: true };
    } catch (error) {
      // Two clicks at once: the unique inquiryId let the other one through
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await prisma.vendorBooking.findUniqueOrThrow({
          where: { inquiryId: inquiry.id },
          select: { id: true },
        });
        return { bookingId: existing.id, created: false };
      }
      throw error;
    }
  },
};
