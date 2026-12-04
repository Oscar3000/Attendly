/**
 * Report a vendor listing (T-813), stored for the operator queue (T-707)
 * POST /api/vendors/[slug]/reports - public: { reason, details, email?, website (honeypot) }.
 *   201 { sent: true }; 404 unless listed; 429 past 5 an hour per IP. A signed-in reporter's
 *   account is recorded with the report
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/current-user";
import { handleRoute } from "@/server/http/errors";
import { getClientIp } from "@/server/http/rate-limit";
import { parseBody } from "@/server/http/validate";
import { reportSchema } from "@/server/validation/vendor-inquiry.schemas";
import { reportListing } from "@/server/vendors/vendor-reports";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const input = await parseBody(request, reportSchema);
  const user = await getCurrentUser(request.headers);
  const result = await reportListing(
    (await params).slug,
    input,
    getClientIp(request),
    user?.id ?? null,
  );
  return NextResponse.json(result, { status: 201 });
});
