/**
 * A vendor's calendar (T-810). Every function takes the vendor's id and only touches that
 * vendor's bookings: another vendor's booking behaves like a missing one. Who the vendor is
 * comes from requireVendorProfile()
 */
import "server-only";
import { Prisma, type VendorBooking, type VendorBookingStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { TAKEN_STATUSES, bookingDays } from "@/lib/vendor-bookings";

export type { VendorBooking };

export interface BookingInput {
  title: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  venueName: string | null;
  status: VendorBookingStatus;
  notes: string | null;
}

const isNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";

// Overlaps [from, to)
const overlapping = (from: Date, to: Date) => ({ startsAt: { lt: to }, endsAt: { gt: from } });

export const vendorBookingRepo = {
  async listBetween(vendorId: string, from: Date, to: Date): Promise<VendorBooking[]> {
    return prisma.vendorBooking.findMany({
      where: { vendorId, ...overlapping(from, to) },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
  },

  async create(vendorId: string, input: BookingInput): Promise<VendorBooking> {
    return prisma.vendorBooking.create({ data: { vendorId, ...input } });
  },

  // Undefined when it isn't this vendor's (or no longer exists)
  async update(
    vendorId: string,
    id: string,
    input: BookingInput,
  ): Promise<VendorBooking | undefined> {
    try {
      return await prisma.vendorBooking.update({ where: { id, vendorId }, data: input });
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
  },

  async remove(vendorId: string, id: string): Promise<boolean> {
    const { count } = await prisma.vendorBooking.deleteMany({ where: { id, vendorId } });
    return count > 0;
  },

  // The vendor's other live bookings on any day this one touches: the calendar's clash warning
  async sameDay(vendorId: string, booking: VendorBooking): Promise<VendorBooking[]> {
    if (booking.status === "CANCELLED") return [];
    const days = new Set(bookingDays(booking.startsAt, booking.endsAt, booking.timezone));
    const DAY = 24 * 60 * 60 * 1000;
    const nearby = await prisma.vendorBooking.findMany({
      where: {
        vendorId,
        id: { not: booking.id },
        status: { not: "CANCELLED" },
        ...overlapping(
          new Date(booking.startsAt.getTime() - 2 * DAY),
          new Date(booking.endsAt.getTime() + 2 * DAY),
        ),
      },
      orderBy: { startsAt: "asc" },
    });
    return nearby.filter((other) =>
      bookingDays(other.startsAt, other.endsAt, other.timezone).some((day) => days.has(day)),
    );
  },

  /**
   * The local dates taken (CONFIRMED or TENTATIVE) between two instants, sorted, for the public
   * availability strip: dates only, nothing about the bookings
   */
  async takenDays(vendorId: string, from: Date, to: Date): Promise<string[]> {
    const bookings = await prisma.vendorBooking.findMany({
      where: { vendorId, status: { in: [...TAKEN_STATUSES] }, ...overlapping(from, to) },
      select: { startsAt: true, endsAt: true, timezone: true },
    });
    const days = new Set(
      bookings.flatMap(({ startsAt, endsAt, timezone }) => bookingDays(startsAt, endsAt, timezone)),
    );
    return [...days].sort();
  },

  // The vendor's calendar feed (T-816): CONFIRMED and TENTATIVE bookings that end after `since`
  async listForFeed(vendorId: string, since: Date, limit: number): Promise<VendorBooking[]> {
    return prisma.vendorBooking.findMany({
      where: { vendorId, status: { in: [...TAKEN_STATUSES] }, endsAt: { gt: since } },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: limit,
    });
  },
};
