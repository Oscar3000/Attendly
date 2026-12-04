/**
 * Review a vendor (T-817), from their public page
 * POST /api/vendors/[slug]/reviews - signed in, with a verified email: { rating (1-5), text,
 *   eventVendorId? (one of the author's past Attendly events the vendor accepted), eventDate
 *   (YYYY-MM-DD) and eventType when there's no eventVendorId }. 201 { review: { id } }; 401
 *   signed out; 403 unverified email or the vendor's own account; 404 a vendor that isn't
 *   listed; 409 already reviewed; 429 past the per-author limit
 */
import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/current-user";
import { handleRoute } from "@/server/http/errors";
import { parseBody } from "@/server/http/validate";
import { reviewSchema } from "@/server/validation/vendor-inquiry.schemas";
import { writeReview } from "@/server/vendors/vendor-reviews";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export const POST = handleRoute(async (request, { params }: RouteParams) => {
  const author = await requireUser(request.headers);
  const input = await parseBody(request, reviewSchema);
  const review = await writeReview((await params).slug, input, author);
  return NextResponse.json({ review: { id: review.id } }, { status: 201 });
});
