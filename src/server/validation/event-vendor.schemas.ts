/**
 * Request schemas for attaching vendors to events (T-812)
 */
import "server-only";
import { z } from "zod";

export const ROLE_MAX = 60;

const role = z
  .string()
  .trim()
  .max(ROLE_MAX, `Keep it under ${ROLE_MAX} characters`)
  .optional()
  .transform((value) => value || null);

// POST /api/events/[eventId]/vendors: a listed vendor, by their page address
export const attachVendorSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1, "Choose a vendor"),
  role,
});

// PATCH /api/events/[eventId]/vendors/[id]
export const vendorRoleSchema = z.object({ role });

// POST /api/vendor/bookings/[id]/respond
export const respondSchema = z.object({ accept: z.boolean() });
