/**
 * Invitation repository
 * All Prisma reads and writes for invitations
 * Every query is scoped to one event (T-306): an invitation in another event behaves exactly
 * like a missing one
 * The date and venue come from the invitation's event (T-304)
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type Event } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type {
  InviteDetails,
  InvitationTableEntry,
  RsvpStatus,
  PrismaRsvpStatus,
  Invitation,
} from "@/lib/types";
import {
  absoluteUrl,
  generateQRCode,
  convertPrismaStatus,
  convertToPrismaStatus,
  convertToInviteDetails,
  eventVenueLabel,
  ticketPath,
} from "@/lib/utils";

// Joined on every read so callers get the event's date and venue, and the slug for ticket links
const withEvent = {
  event: {
    select: {
      slug: true,
      date: true,
      timezone: true,
      type: true,
      venueName: true,
      venueAddress: true,
    },
  },
} as const;

// The guest's ticket link and its QR code, made from the token on every read rather than stored,
// so they always point at the current address (T-503)
async function ticketFor(slug: string, accessToken: string) {
  const path = ticketPath(slug, accessToken);
  return { ticketUrl: absoluteUrl(path), qrCode: await generateQRCode(path) };
}

// An owner read: the invitation plus its ticket link and QR code
type InvitationRow = Invitation & { accessToken: string; event: { slug: string } };
async function withTicket(invitation: InvitationRow): Promise<InviteDetails> {
  return {
    ...convertToInviteDetails(invitation),
    ...(await ticketFor(invitation.event.slug, invitation.accessToken)),
  };
}

// The secret in a guest's ticket link (T-501): 32 random bytes, URL-safe
export const newAccessToken = () => randomBytes(32).toString("base64url");

// Prisma's "record to update/delete does not exist" (including a match on id but not eventId)
const isNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";

export interface BulkCreateResult {
  created: { row: number; name: string; id: string }[];
  failed: { row: number; name: string; error: string }[];
  summary: { total: number; createdCount: number; failedCount: number };
}

// What a guest's ticket page shows about their invitation (T-502)
export interface GuestTicket {
  id: string;
  name: string;
  plusOne: number;
  status: RsvpStatus;
}

type InvitationUpdates = {
  name?: string | undefined;
  status?: RsvpStatus | undefined;
  plusOne?: number | undefined;
};

// Shared by the updates below. The date and venue are changed on the event
async function update(
  where: Prisma.InvitationWhereUniqueInput,
  updates: InvitationUpdates,
): Promise<InviteDetails | undefined> {
  const data: Prisma.InvitationUpdateInput = {};
  if (updates.name !== undefined) data.name = updates.name;
  if (updates.plusOne !== undefined) data.plusOne = updates.plusOne;
  if (updates.status !== undefined) data.status = convertToPrismaStatus(updates.status);
  // Pending means nobody has arrived, and checking in confirms: a host setting it is starting
  // over, so the ticket admits everyone on it again, whoever scanned it before
  if (updates.status === "pending") {
    data.admittedCount = 0;
    data.checkIns = { deleteMany: {} };
    data.respondedAt = null;
  } else if (updates.status !== undefined) {
    // A reply is when the status changes, not every save of the form (T-706)
    const current = await prisma.invitation.findUnique({ where, select: { status: true } });
    if (current && current.status !== data.status) data.respondedAt = new Date();
  }

  try {
    const updated = await prisma.invitation.update({ where, data, include: withEvent });
    return withTicket(updated);
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

// How the dashboard groups replies; its counts come from metricsRepo.getAdminMetrics
export type ReplyGroup = "confirmed" | "pending" | "declined";

const REPLY_GROUP_STATUSES: Record<ReplyGroup, PrismaRsvpStatus[]> = {
  confirmed: ["CONFIRMED"],
  pending: ["PENDING"],
  declined: ["DECLINED", "RESCINDED"],
};

export const invitationRepo = {
  // Get all invitations in an event
  async getAllInvitations(eventId: string): Promise<InviteDetails[]> {
    const invitations = await prisma.invitation.findMany({
      where: { eventId },
      orderBy: { createdAt: "desc" },
      include: withEvent,
    });
    return Promise.all(invitations.map(withTicket));
  },

  // Get an invitation by ID within an event
  async getInvitationById(eventId: string, id: string): Promise<InviteDetails | undefined> {
    const invitation = await prisma.invitation.findUnique({
      where: { id, eventId },
      include: withEvent,
    });
    return invitation ? withTicket(invitation) : undefined;
  },

  // Create new invitation for an event
  async createInvitation(
    event: Pick<Event, "id">,
    invitation: { name: string; status: RsvpStatus; plusOne?: number | undefined },
  ): Promise<InviteDetails> {
    const created = await prisma.invitation.create({
      data: {
        name: invitation.name,
        accessToken: newAccessToken(),
        eventId: event.id,
        status: convertToPrismaStatus(invitation.status),
        plusOne: invitation.plusOne ?? 0,
        // Added already answered: that counts as the reply (T-706)
        respondedAt: invitation.status === "pending" ? null : new Date(),
      },
      include: withEvent,
    });
    return withTicket(created);
  },

  // Create many invitations in an event. Each row succeeds or fails on its own; rows with an
  // empty name are reported, not created
  async createInvitations(
    event: Pick<Event, "id" | "date" | "timezone" | "venueName" | "venueAddress">,
    status: RsvpStatus,
    rows: { name: string; plusOne?: number | undefined }[],
  ): Promise<BulkCreateResult> {
    const created: BulkCreateResult["created"] = [];
    const failed: BulkCreateResult["failed"] = [];

    for (const [index, row] of rows.entries()) {
      const rowNum = index + 1;
      const name = row.name.trim();
      if (!name) {
        failed.push({ row: rowNum, name: row.name, error: "Name is required" });
        continue;
      }
      try {
        const invite = await invitationRepo.createInvitation(event, {
          name,
          status,
          plusOne: row.plusOne,
        });
        created.push({ row: rowNum, name, id: invite.id });
      } catch (err) {
        failed.push({
          row: rowNum,
          name,
          error: err instanceof Error ? err.message : "Unknown error",
        });
      }
    }

    return {
      created,
      failed,
      summary: { total: rows.length, createdCount: created.length, failedCount: failed.length },
    };
  },

  // Update an invitation within an event. Missing or undefined fields are left unchanged
  async updateInvitation(
    eventId: string,
    id: string,
    updates: InvitationUpdates,
  ): Promise<InviteDetails | undefined> {
    return update({ id, eventId }, updates);
  },

  // Delete an invitation within an event
  async deleteInvitation(eventId: string, id: string): Promise<boolean> {
    try {
      await prisma.invitation.delete({ where: { id, eventId } });
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  },

  // Update the RSVP status of an invitation within an event
  async updateRsvpStatus(
    eventId: string,
    id: string,
    status: RsvpStatus,
  ): Promise<InviteDetails | undefined> {
    return update({ id, eventId }, { status });
  },

  // A guest's ticket by its secret, within the event their link names; another event's token
  // is treated as unknown
  async getTicket(eventId: string, accessToken: string): Promise<GuestTicket | undefined> {
    const invitation = await prisma.invitation.findUnique({
      where: { accessToken, eventId },
      select: { id: true, name: true, plusOne: true, status: true },
    });
    return invitation
      ? { ...invitation, status: convertPrismaStatus(invitation.status as PrismaRsvpStatus) }
      : undefined;
  },

  // Get an event's invitation list with pagination
  async getAdminInvitations(
    eventId: string,
    page: number = 1,
    limit: number = 10,
    search: string = "",
    group?: ReplyGroup,
  ): Promise<{
    invitations: InvitationTableEntry[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const skip = (page - 1) * limit;
    const where = {
      eventId,
      ...(search.trim() && { name: { contains: search.trim(), mode: "insensitive" as const } }),
      ...(group && { status: { in: REPLY_GROUP_STATUSES[group] } }),
    };

    const [invitations, total] = await Promise.all([
      prisma.invitation.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          accessToken: true,
          plusOne: true,
          ...withEvent,
        },
      }),
      prisma.invitation.count({ where }),
    ]);

    return {
      invitations: await Promise.all(
        invitations.map(async (invitation) => {
          const { ticketUrl, qrCode } = await ticketFor(
            invitation.event.slug,
            invitation.accessToken,
          );
          return {
            id: invitation.id,
            name: invitation.name,
            eventDate: invitation.event.date,
            venue: eventVenueLabel(invitation.event),
            status: convertPrismaStatus(invitation.status as PrismaRsvpStatus),
            hasQrCode: Boolean(qrCode),
            qrCode: qrCode || undefined,
            ticketUrl,
            plusOne: invitation.plusOne,
            createdAt: invitation.createdAt,
            updatedAt: invitation.updatedAt,
          };
        }),
      ),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },
};
