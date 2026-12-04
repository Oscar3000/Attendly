/**
 * The vendor's reply to a review of their business (T-817b)
 * POST /api/vendor/reviews/[id]/reply - { reply }: once per review; the author is emailed.
 *   200 { review: { id } }; 404 for another vendor's review or a hidden one; 409 once replied
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { reviewReplySchema } from "@/server/validation/vendor-inquiry.schemas";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { replyToReview } from "@/server/vendors/vendor-reviews";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const { profile } = await requireVendorProfile(request.headers);
  const { reply } = await parseBody(request, reviewReplySchema);
  const review = await replyToReview(profile, (await params).id, reply);
  return NextResponse.json({ review });
});
