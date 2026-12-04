/**
 * Vendors attached to events (T-812). Host-side functions take the event's id and only touch
 * its links; vendor-side ones take the vendor's id and only touch theirs. Another event's or
 * vendor's link behaves like a missing one. A link and its booking change together
 */
import "server-only";
import { Prisma, type EventVendorStatus, type VendorCategory } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { BookingInput } from "./vendor-booking.repo";
import { publicVendorWhere } from "./vendor.repo";

// Whether the host can review an attached vendor for this event (T-817b): "open" once the
// vendor accepted, the event has passed and the vendor is listed; "done" once they have
export type EventVendorReview = "open" | "done";

export type { EventVendorStatus };

export interface AttachedVendor {
  id: string;
  role: string | null;
  status: EventVendorStatus;
  createdAt: Date;
  vendor: {
    id: string;
    slug: string;
    businessName: string;
    category: VendorCategory;
    country: string;
    region: string;
    coverImageId: string | null;
  };
}

// What the vendor's calendar shows about an event booking: never the guest list
export interface BookingEventLink {
  status: EventVendorStatus;
  role: string | null;
  // Confirmed guests and their plus-ones, once the vendor accepted
  headcount: number | null;
}

const vendorSelect = {
  id: true,
  slug: true,
  businessName: true,
  category: true,
  country: true,
  region: true,
  images: { select: { id: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 1 },
} satisfies Prisma.VendorProfileSelect;

type LinkRow = {
  id: string;
  role: string | null;
  status: EventVendorStatus;
  createdAt: Date;
  vendor: Omit<AttachedVendor["vendor"], "coverImageId"> & { images: { id: string }[] };
};

const toAttached = ({ vendor: { images, ...vendor }, ...link }: LinkRow): AttachedVendor => ({
  ...link,
  vendor: { ...vendor, coverImageId: images[0]?.id ?? null },
});

const linkSelect = {
  id: true,
  role: true,
  status: true,
  createdAt: true,
  vendor: { select: vendorSelect },
} satisfies Prisma.EventVendorSelect;

// Confirmed invitations and their plus-ones: who's coming, as a number
async function confirmedHeadcount(eventIds: string[]): Promise<Map<string, number>> {
  if (eventIds.length === 0) return new Map();
  const rows = await prisma.invitation.groupBy({
    by: ["eventId"],
    where: { eventId: { in: eventIds }, status: "CONFIRMED" },
    _count: { _all: true },
    _sum: { plusOne: true },
  });
  return new Map(rows.map((row) => [row.eventId, row._count._all + (row._sum.plusOne ?? 0)]));
}

export const eventVendorRepo = {
  async listForEvent(eventId: string): Promise<AttachedVendor[]> {
    const links = await prisma.eventVendor.findMany({
      where: { eventId },
      select: linkSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return links.map(toAttached);
  },

  /**
   * Attach the vendor and put a TENTATIVE booking in their calendar, together. Undefined when
   * the vendor is already attached to this event
   */
  async attach(
    eventId: string,
    vendorId: string,
    role: string | null,
    booking: BookingInput,
  ): Promise<AttachedVendor | undefined> {
    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.vendorBooking.create({
          data: { ...booking, vendorId, eventId },
          select: { id: true },
        });
        const link = await tx.eventVendor.create({
          data: { eventId, vendorId, role, bookingId: created.id },
          select: linkSelect,
        });
        return toAttached(link);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return undefined;
      }
      throw error;
    }
  },

  async setRole(
    eventId: string,
    id: string,
    role: string | null,
  ): Promise<AttachedVendor | undefined> {
    const { count } = await prisma.eventVendor.updateMany({
      where: { id, eventId },
      data: { role },
    });
    if (count === 0) return undefined;
    return toAttached(
      await prisma.eventVendor.findUniqueOrThrow({ where: { id }, select: linkSelect }),
    );
  },

  /**
   * Detach: the link goes, and the vendor's booking is cancelled, not deleted, so their
   * calendar keeps the history. Undefined when it isn't this event's
   */
  async remove(eventId: string, id: string): Promise<{ vendorId: string } | undefined> {
    return prisma.$transaction(async (tx) => {
      const link = await tx.eventVendor.findFirst({
        where: { id, eventId },
        select: { vendorId: true, bookingId: true },
      });
      if (!link) return undefined;
      await tx.eventVendor.delete({ where: { id } });
      if (link.bookingId) {
        await tx.vendorBooking.update({
          where: { id: link.bookingId },
          data: { status: "CANCELLED" },
        });
      }
      return { vendorId: link.vendorId };
    });
  },

  /**
   * The vendor's answer, from their calendar: accepting confirms the booking, declining cancels
   * it. Undefined unless the booking is this vendor's and came from an event
   */
  async respond(vendorId: string, bookingId: string, accept: boolean) {
    return prisma.$transaction(async (tx) => {
      const link = await tx.eventVendor.findFirst({
        where: { bookingId, vendorId },
        select: {
          id: true,
          event: { select: { id: true, title: true, owner: { select: { email: true } } } },
        },
      });
      if (!link) return undefined;
      await tx.eventVendor.update({
        where: { id: link.id },
        data: { status: accept ? "ACCEPTED" : "DECLINED" },
      });
      await tx.vendorBooking.update({
        where: { id: bookingId },
        data: { status: accept ? "CONFIRMED" : "CANCELLED" },
      });
      return {
        eventId: link.event.id,
        eventTitle: link.event.title,
        hostEmail: link.event.owner.email,
      };
    });
  },

  // For the vendor's calendar: each event booking's link, with the headcount once accepted
  async linksForBookings(
    vendorId: string,
    bookingIds: string[],
  ): Promise<Map<string, BookingEventLink>> {
    if (bookingIds.length === 0) return new Map();
    const links = await prisma.eventVendor.findMany({
      where: { vendorId, bookingId: { in: bookingIds } },
      select: { bookingId: true, eventId: true, status: true, role: true },
    });
    const headcounts = await confirmedHeadcount(
      links.filter(({ status }) => status === "ACCEPTED").map(({ eventId }) => eventId),
    );
    return new Map(
      links.map(({ bookingId, eventId, status, role }) => [
        bookingId!,
        { status, role, headcount: status === "ACCEPTED" ? (headcounts.get(eventId) ?? 0) : null },
      ]),
    );
  },

  // Each reviewable link's state for the event's owner (T-817b); others aren't in the map
  async reviewStates(
    eventId: string,
    ownerId: string,
    now = new Date(),
  ): Promise<Map<string, EventVendorReview>> {
    const links = await prisma.eventVendor.findMany({
      where: {
        eventId,
        status: "ACCEPTED",
        event: { ownerId, date: { lt: now } },
        vendor: publicVendorWhere(now),
      },
      select: { id: true, _count: { select: { reviews: { where: { authorUserId: ownerId } } } } },
    });
    return new Map(
      links.map(({ id, _count }) => [
        id,
        _count.reviews > 0 ? ("done" as const) : ("open" as const),
      ]),
    );
  },
};
