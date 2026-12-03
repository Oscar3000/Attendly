/**
 * The public vendor directory as JSON (T-807): GET /api/vendors?category=&eventType=&country=
 * &region=&q=&page=, the same query and order as /vendors. Public, no sign-in; only what a
 * directory card shows (VendorCard), never contacts or review state
 */
import { NextResponse } from "next/server";
import { handleRoute } from "@/server/http/errors";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { parseDirectoryQuery } from "@/lib/vendor-directory";

export const GET = handleRoute(async (request) => {
  const query = parseDirectoryQuery(request.nextUrl.searchParams);
  const result = await vendorRepo.list(query, query.page);
  return NextResponse.json(
    {
      ...result,
      vendors: result.vendors.map((card) => ({
        ...card,
        coverImageUrl: card.coverImageId ? `/uploads/${card.coverImageId}.webp` : null,
      })),
    },
    // Placements change the order at most daily; a minute of caching costs nothing
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
});
