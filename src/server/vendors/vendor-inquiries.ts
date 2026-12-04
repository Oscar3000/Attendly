/**
 * Inquiries (T-811): a host's message from a vendor's page, saved for the vendor and relayed by
 * email with Reply-To the host, so the conversation carries on outside Attendly. The vendor's
 * address is never shown. Abuse is held off by a honeypot field and two limits (per IP, per
 * vendor); both limits live in memory, one app instance, until a shared store (Redis) exists
 */
import "server-only";
import { BadRequestError, NotFoundError } from "@/server/http/errors";
import { createRequestLimiter } from "@/server/http/rate-limit";
import type { CurrentUser } from "@/server/auth/current-user";
import {
  vendorInquiryRepo,
  type InquiryWithBooking,
} from "@/server/repositories/vendor-inquiry.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import type { InquiryInput } from "@/server/validation/vendor-inquiry.schemas";
import { HONEYPOT_FIELD, type InquiryEventOption } from "@/lib/vendor-inquiries";
import { vendorCountry } from "@/lib/vendor-countries";
import { formatEventDate, utcToZonedLocal, zonedTimeToUtc } from "@/lib/timezones";
import { absoluteUrl } from "@/lib/utils";
import { inquiryEmail, inquiryReceiptEmail, sendVendorEmails } from "./vendor-emails";

const HOUR = 60 * 60 * 1000;
// A host writing to several vendors in one sitting is fine; a script isn't
export const perIpLimiter = createRequestLimiter({ name: "inquiry-ip", max: 10, windowMs: HOUR });
export const perVendorLimiter = createRequestLimiter({
  name: "inquiry-vendor",
  max: 30,
  windowMs: 24 * HOUR,
});

const DAY = 24 * HOUR;

// The signed-in sender's events for the form's picker, from yesterday on
export async function inquiryEventOptions(
  userId: string,
  now = new Date(),
): Promise<InquiryEventOption[]> {
  const events = await vendorInquiryRepo.eventOptions(userId, new Date(now.getTime() - DAY));
  return events.map(({ id, title, date, timezone, venueName, guests }) => ({
    id,
    title,
    date: utcToZonedLocal(date, timezone).slice(0, 10),
    venue: venueName,
    guests,
  }));
}

// "Saturday, May 22, 2027" for a date-only value
const longDate = (date: Date) => formatEventDate(date, "UTC");

export async function sendInquiry(
  slug: string,
  input: InquiryInput,
  sender: { ip: string; user: CurrentUser | null },
): Promise<{ sent: true }> {
  await perIpLimiter.consume(sender.ip);
  // A bot filled the field people never see: say it worked, and do nothing
  if (input[HONEYPOT_FIELD]) return { sent: true };

  const profile = await vendorRepo.getBySlug(slug);
  if (!profile) throw new NotFoundError("Vendor not found");
  await perVendorLimiter.consume(profile.id);

  let eventTitle: string | null = null;
  if (input.eventId) {
    // Only the sender's own event: anyone else's id is refused, not quietly attached
    eventTitle = sender.user
      ? ((await vendorInquiryRepo.ownedEventTitle(sender.user.id, input.eventId)) ?? null)
      : null;
    if (!eventTitle) {
      throw new BadRequestError("Invalid request body", {
        formErrors: [],
        fieldErrors: { eventId: ["Choose one of your events, or none"] },
      });
    }
  }

  const eventDate = input.eventDate ? new Date(`${input.eventDate}T00:00:00Z`) : null;
  await vendorInquiryRepo.create({
    vendorId: profile.id,
    eventId: input.eventId,
    fromUserId: sender.user?.id ?? null,
    name: input.name,
    email: input.email,
    phone: input.phone,
    eventDate,
    venue: input.venue,
    guests: input.guests,
    message: input.message,
  });

  const vendorAddress = profile.contactEmail ?? (await vendorRepo.ownerEmail(profile.userId));
  await sendVendorEmails(
    ...(vendorAddress
      ? [
          inquiryEmail(vendorAddress, {
            businessName: profile.businessName,
            name: input.name,
            email: input.email,
            phone: input.phone,
            eventDate: eventDate ? longDate(eventDate) : null,
            venue: input.venue,
            guests: input.guests,
            eventTitle,
            message: input.message,
          }),
        ]
      : []),
    inquiryReceiptEmail(input.email, profile.businessName, absoluteUrl(`/vendors/${profile.slug}`)),
  );
  return { sent: true };
}

/**
 * "Add to calendar": an INQUIRY booking on the inquiry's date, 10:00 to 18:00 on the vendor's
 * country's clock (the vendor sets the real times), once per inquiry
 */
export async function bookingFromInquiry(profile: VendorProfile, inquiry: InquiryWithBooking) {
  if (!inquiry.eventDate) {
    throw new BadRequestError(
      "This inquiry has no event date. Add the booking from your calendar.",
    );
  }
  const timezone = vendorCountry(profile.country)?.timeZone ?? "UTC";
  const day = inquiry.eventDate.toISOString().slice(0, 10);
  const result = await vendorInquiryRepo.addBooking(profile.id, inquiry.id, {
    title: `Inquiry from ${inquiry.name}`,
    startsAt: zonedTimeToUtc(`${day}T10:00`, timezone),
    endsAt: zonedTimeToUtc(`${day}T18:00`, timezone),
    timezone,
    venueName: inquiry.venue,
    status: "INQUIRY",
    notes: [
      `${inquiry.name} · ${inquiry.email}${inquiry.phone ? ` · ${inquiry.phone}` : ""}`,
      inquiry.guests ? `About ${inquiry.guests} guests` : null,
      inquiry.message,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 2000),
  });
  if (!result) throw new NotFoundError("Inquiry not found");
  return result;
}
