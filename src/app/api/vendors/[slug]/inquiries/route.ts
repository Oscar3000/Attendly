/**
 * Send a vendor an inquiry (T-811), from their public page
 * POST /api/vendors/[slug]/inquiries - public: { name, email, phone?, eventDate? (YYYY-MM-DD),
 *   venue?, guests?, message, eventId? (one of the signed-in sender's events), website (the
 *   honeypot, left empty by people) }. 201 { sent: true }; 404 for a vendor that isn't listed;
 *   429 past the per-IP or per-vendor limit
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/current-user";
import { handleRoute } from "@/server/http/errors";
import { getClientIp } from "@/server/http/rate-limit";
import { parseBody } from "@/server/http/validate";
import { inquirySchema } from "@/server/validation/vendor-inquiry.schemas";
import { sendInquiry } from "@/server/vendors/vendor-inquiries";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const input = await parseBody(request, inquirySchema);
  const user = await getCurrentUser(request.headers);
  const result = await sendInquiry((await params).slug, input, { ip: getClientIp(request), user });
  return NextResponse.json(result, { status: 201 });
});
