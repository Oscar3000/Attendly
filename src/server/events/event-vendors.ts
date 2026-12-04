/**
 * Attaching vendors to an event (T-812). The host attaches a listed vendor by their page
 * address; the vendor gets a TENTATIVE booking for the event's day and an email, and answers
 * from their calendar, which updates the host's view too. The vendor never sees the guest list
 */
import "server-only";
import type { Event } from "@/server/repositories/event.repo";
import { eventVendorRepo, type AttachedVendor } from "@/server/repositories/event-vendor.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ConflictError, NotFoundError } from "@/server/http/errors";
import type { CurrentUser } from "@/server/auth/current-user";
import {
  attachedEmail,
  detachedEmail,
  sendVendorEmails,
  vendorAnsweredEmail,
} from "@/server/vendors/vendor-emails";
import { formatEventDateTime } from "@/lib/timezones";
import { absoluteUrl } from "@/lib/utils";

// An event has a start, not an end: the vendor's booking covers the six hours from it, which
// they can change in their calendar
export const EVENT_BOOKING_HOURS = 6;
const HOUR = 60 * 60 * 1000;

const vendorAddress = async (vendor: VendorProfile) =>
  vendor.contactEmail ?? (await vendorRepo.ownerEmail(vendor.userId));

export async function attachVendor(
  host: CurrentUser,
  event: Event,
  input: { slug: string; role: string | null },
): Promise<AttachedVendor> {
  // Only a vendor in the directory: drafts and suspended listings can't be attached
  const vendor = await vendorRepo.getBySlug(input.slug);
  if (!vendor) throw new NotFoundError("Vendor not found");

  const attached = await eventVendorRepo.attach(event.id, vendor.id, input.role, {
    title: event.title,
    startsAt: event.date,
    endsAt: new Date(event.date.getTime() + EVENT_BOOKING_HOURS * HOUR),
    timezone: event.timezone,
    venueName: event.venueName,
    status: "TENTATIVE",
    notes: null,
  });
  if (!attached) throw new ConflictError(`${vendor.businessName} is already on this event`);

  const to = await vendorAddress(vendor);
  if (to) {
    await sendVendorEmails(
      attachedEmail(to, {
        hostName: host.name,
        eventTitle: event.title,
        when: formatEventDateTime(event.date, event.timezone),
        venue: event.venueName,
        role: input.role,
      }),
    );
  }
  return attached;
}

export async function detachVendor(host: CurrentUser, event: Event, linkId: string): Promise<void> {
  const removed = await eventVendorRepo.remove(event.id, linkId);
  if (!removed) throw new NotFoundError("Vendor not found on this event");

  const vendor = await vendorRepo.findById(removed.vendorId);
  const to = vendor && (await vendorAddress(vendor));
  if (to)
    await sendVendorEmails(detachedEmail(to, { hostName: host.name, eventTitle: event.title }));
}

// The vendor's answer to an event booking, from their calendar; the host is told
export async function respondToEventBooking(
  vendor: VendorProfile,
  bookingId: string,
  accept: boolean,
): Promise<void> {
  const answered = await eventVendorRepo.respond(vendor.id, bookingId, accept);
  if (!answered) throw new NotFoundError("No event invitation for this booking");

  await sendVendorEmails(
    vendorAnsweredEmail(answered.hostEmail, {
      businessName: vendor.businessName,
      eventTitle: answered.eventTitle,
      accepted: accept,
      eventUrl: absoluteUrl(`/dashboard/events/${answered.eventId}/vendors`),
    }),
  );
}
