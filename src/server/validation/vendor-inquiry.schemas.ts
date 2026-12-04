/**
 * Request schemas for the public forms on a vendor's page: inquiries (T-811), reports (T-813)
 * and reviews (T-817)
 */
import "server-only";
import { z } from "zod";
import {
  GUESTS_MAX,
  HONEYPOT_FIELD,
  MESSAGE_MAX,
  MESSAGE_MIN,
  NAME_MAX,
  VENUE_MAX,
} from "@/lib/vendor-inquiries";
import { DEFAULT_VENDOR_COUNTRY, normalizePhone } from "@/lib/vendor-countries";
import {
  REPORT_DETAILS_MAX,
  REPORT_DETAILS_MIN,
  REPORT_REASONS,
  REVIEW_REPORT_REASONS,
  type ReportReason,
  type ReviewReportReason,
} from "@/lib/vendor-reports";
import { REPLY_MAX, REVIEW_TEXT_MAX, REVIEW_TEXT_MIN } from "@/lib/vendor-reviews";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((value) => value || null);

// POST /api/vendors/[slug]/inquiries: the form on a vendor's page
export const inquirySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter your name")
      .max(NAME_MAX, `Keep it under ${NAME_MAX} characters`),
    email: z
      .email("Enter your email address")
      .max(254)
      .transform((value) => value.toLowerCase()),
    phone: optional(40),
    eventDate: z
      .union([z.iso.date("Enter a date"), z.literal("")])
      .optional()
      .transform((value) => value || null),
    venue: optional(VENUE_MAX),
    guests: z
      .union([
        z.coerce.number().int("Enter a whole number").min(1, "At least 1").max(GUESTS_MAX),
        z.literal(""),
      ])
      .optional()
      .transform((value) => (value === "" || value === undefined ? null : value)),
    message: z
      .string()
      .trim()
      .min(MESSAGE_MIN, "Tell the vendor a little about what you need")
      .max(MESSAGE_MAX, `Keep it under ${MESSAGE_MAX} characters`),
    // One of the signed-in sender's events; checked against their account
    eventId: optional(64),
    [HONEYPOT_FIELD]: z.string().optional(),
  })
  .transform((input, ctx) => {
    if (!input.phone) return { ...input, phone: null };
    // Numbers are read as Nigerian unless they start with +: the launch market
    const phone = normalizePhone(DEFAULT_VENDOR_COUNTRY, input.phone);
    if (!phone) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Enter a phone number, e.g. 0801 234 5678",
      });
      return z.NEVER;
    }
    return { ...input, phone };
  });

export type InquiryInput = z.infer<typeof inquirySchema>;

// PATCH /api/vendor/inquiries/[id]
export const inquiryStatusSchema = z.object({
  status: z.enum(["NEW", "REPLIED", "ARCHIVED"], "Choose a status"),
});

// POST /api/vendors/[slug]/reports (T-813): a listing, or with `reviewId` one of its reviews
// (T-817d), whose reasons are their own list
export const reportSchema = z
  .object({
    reason: z.string().max(40),
    details: z
      .string()
      .trim()
      .min(REPORT_DETAILS_MIN, "Tell us a little more, so we can check")
      .max(REPORT_DETAILS_MAX, `Keep it under ${REPORT_DETAILS_MAX} characters`),
    email: z
      .union([z.email("Enter an email address, or leave it empty").max(254), z.literal("")])
      .optional()
      .transform((value) => value?.toLowerCase() || null),
    reviewId: optional(64),
    [HONEYPOT_FIELD]: z.string().optional(),
  })
  .superRefine((input, ctx) => {
    const reasons: readonly { value: string }[] = input.reviewId
      ? REVIEW_REPORT_REASONS
      : REPORT_REASONS;
    if (!reasons.some(({ value }) => value === input.reason)) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Choose what's wrong" });
    }
  })
  .transform((input) => ({ ...input, reason: input.reason as ReportReason | ReviewReportReason }));

export type ReportInput = z.infer<typeof reportSchema>;

// POST /api/vendors/[slug]/reviews (T-817): about an Attendly event of the author's
// (`eventVendorId`), or a hire outside Attendly, which says when and what kind of event
export const reviewSchema = z
  .object({
    rating: z.coerce
      .number()
      .int("Choose a rating")
      .min(1, "Choose a rating")
      .max(5, "Choose a rating"),
    text: z
      .string()
      .trim()
      .min(REVIEW_TEXT_MIN, "Tell others a little more about how it went")
      .max(REVIEW_TEXT_MAX, `Keep it under ${REVIEW_TEXT_MAX} characters`),
    eventVendorId: optional(64),
    eventDate: z
      .union([z.iso.date("Enter a date"), z.literal("")])
      .optional()
      .transform((value) => value || null),
    eventType: z
      .union([z.enum(["WEDDING", "BIRTHDAY", "CORPORATE", "OTHER"]), z.literal("")])
      .optional()
      .transform((value) => value || null),
  })
  .superRefine((input, ctx) => {
    if (input.eventVendorId) return;
    if (!input.eventDate) {
      ctx.addIssue({ code: "custom", path: ["eventDate"], message: "When was your event?" });
    }
    if (!input.eventType) {
      ctx.addIssue({ code: "custom", path: ["eventType"], message: "What kind of event was it?" });
    }
  });

export type ReviewInput = z.infer<typeof reviewSchema>;

// POST /api/vendor/reviews/[id]/reply (T-817b): the vendor's one reply
export const reviewReplySchema = z.object({
  reply: z
    .string()
    .trim()
    .min(1, "Write your reply")
    .max(REPLY_MAX, `Keep it under ${REPLY_MAX} characters`),
});
