/**
 * Utility functions for the Attendly application
 * Following functional programming principles and TypeScript best practices
 */

import QRCode from "qrcode";
import type {
  RsvpStatus,
  PrismaRsvpStatus,
  Invitation,
  InvitationEvent,
  InviteDetails,
} from "./types";

/**
 * Formats a date to a human-readable string
 * @param date - The date to format
 * @param options - Intl.DateTimeFormat options
 * @returns Formatted date string
 */
export function formatDate(
  date: Date,
  options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "long",
    day: "numeric",
  },
): string {
  return new Intl.DateTimeFormat("en-US", options).format(date);
}

/**
 * Formats a date to a time string
 * @param date - The date to format
 * @returns Formatted time string (HH:MM AM/PM)
 */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Combines class names, filtering out falsy values
 * @param classes - Array of class names or conditional classes
 * @returns Combined class string
 */
export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * Validates an email address using a standard regex pattern
 * @param email - Email address to validate
 * @returns True if email is valid
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Capitalizes the first letter of a string
 * @param str - String to capitalize
 * @returns Capitalized string
 */
export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * An absolute URL on this app, for links that leave the site (QR codes, shared links)
 * @param path - Starts with "/"
 */
export function absoluteUrl(path: string): string {
  const rawBase = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const baseUrl = /^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`;
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

/**
 * The path of a guest's ticket page (T-502); its QR code encodes the absolute URL
 */
export function ticketPath(slug: string, accessToken: string): string {
  return `/e/${slug}/i/${accessToken}`;
}

/**
 * The ticket token in a scanned QR code (T-504): a ticket URL, on any host, or the bare token
 * @returns The token, or undefined if the scan isn't a ticket
 */
export function ticketTokenFrom(scanned: string): string | undefined {
  const match = /^(?:\S*\/e\/[^/?#\s]+\/i\/)?([A-Za-z0-9_-]{43})\/?(?:[?#]\S*)?$/.exec(
    scanned.trim(),
  );
  return match?.[1];
}

/**
 * Generates a QR code data URL for a link on this app
 * @param path - The path the QR code opens, e.g. ticketPath(...)
 * @returns Promise resolving to QR code data URL, or "" if generation fails
 */
export async function generateQRCode(path: string): Promise<string> {
  try {
    const qrCodeDataURL = await QRCode.toDataURL(absoluteUrl(path), {
      width: 200,
      margin: 2,
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    });
    return qrCodeDataURL;
  } catch (error) {
    console.error("Error generating QR code:", error);
    return "";
  }
}

/**
 * Convert Prisma enum to our app enum
 * @param status - Prisma RSVP status
 * @returns Application RSVP status
 */
export function convertPrismaStatus(status: PrismaRsvpStatus): RsvpStatus {
  const statusMap: Record<PrismaRsvpStatus, RsvpStatus> = {
    PENDING: "pending",
    CONFIRMED: "confirmed",
    DECLINED: "declined",
    RESCINDED: "rescinded",
  };
  return statusMap[status];
}

/**
 * Convert our app enum to Prisma enum
 * @param status - Application RSVP status
 * @returns Prisma RSVP status
 */
export function convertToPrismaStatus(status: RsvpStatus): PrismaRsvpStatus {
  const statusMap: Record<RsvpStatus, PrismaRsvpStatus> = {
    pending: "PENDING",
    confirmed: "CONFIRMED",
    declined: "DECLINED",
    rescinded: "RESCINDED",
  };
  return statusMap[status];
}

/**
 * The one-line venue shown on invitations: the venue's name, else its address
 */
export function eventVenueLabel(event: InvitationEvent): string {
  return event.venueName ?? event.venueAddress ?? "";
}

/**
 * Convert Prisma model to our app type
 * @param invitation - Prisma invitation object
 * @returns Application invitation details
 */
export function convertToInviteDetails(invitation: Invitation): InviteDetails {
  return {
    id: invitation.id,
    name: invitation.name,
    // Repository reads add the ticket link and its QR code (invitation.repo.ts)
    qrCode: "",
    eventId: invitation.eventId,
    eventDate: invitation.event.date,
    eventTimezone: invitation.event.timezone,
    eventType: invitation.event.type,
    venue: eventVenueLabel(invitation.event),
    status: convertPrismaStatus(invitation.status),
    plusOne: invitation.plusOne,
    createdAt: invitation.createdAt,
    updatedAt: invitation.updatedAt,
  };
}

/**
 * Where to go after logging in or signing up: `?next=` when it's a path on this site, else the
 * dashboard. Refuses "//host" and "/\host", which browsers treat as another site
 */
export function safeNextPath(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : "/dashboard";
}
