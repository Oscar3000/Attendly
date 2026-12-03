/**
 * Request schemas for the vendor calendar (T-810). Times arrive as datetime-local values on the
 * booking's own wall clock and are stored in UTC, like events
 */
import "server-only";
import { z } from "zod";
import { MAX_BOOKING_DAYS, NOTES_MAX, TITLE_MAX, VENUE_MAX } from "@/lib/vendor-bookings";
import { isValidTimeZone, zonedTimeToUtc } from "@/lib/timezones";

const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Enter a date and time");
const DAY = 24 * 60 * 60 * 1000;

const clearable = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((value) => value || null);

// POST and PUT: every field of the booking form; blank optional fields are cleared
export const bookingSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Give the booking a name")
      .max(TITLE_MAX, `Keep it under ${TITLE_MAX} characters`),
    startsAt: localDateTime,
    endsAt: localDateTime,
    timezone: z.string().refine(isValidTimeZone, "Choose a time zone"),
    venueName: clearable(VENUE_MAX),
    status: z.enum(["INQUIRY", "TENTATIVE", "CONFIRMED", "CANCELLED"], "Choose a status"),
    notes: clearable(NOTES_MAX),
  })
  .transform((input, ctx) => {
    const startsAt = zonedTimeToUtc(input.startsAt, input.timezone);
    const endsAt = zonedTimeToUtc(input.endsAt, input.timezone);
    if (endsAt <= startsAt) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "End after it starts" });
      return z.NEVER;
    }
    if (endsAt.getTime() - startsAt.getTime() > MAX_BOOKING_DAYS * DAY) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: `A booking can last up to ${MAX_BOOKING_DAYS} days`,
      });
      return z.NEVER;
    }
    return { ...input, startsAt, endsAt };
  });

export type BookingBody = z.infer<typeof bookingSchema>;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// GET: the local dates to cover, at most about six months at a time
export const bookingRangeSchema = z
  .object({ from: date, to: date })
  .refine(({ from, to }) => from <= to, { message: "from must be before to", path: ["to"] })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= 200 * DAY, {
    message: "Ask for at most 200 days",
    path: ["to"],
  });

export const availabilitySchema = z.object({ show: z.boolean() });
