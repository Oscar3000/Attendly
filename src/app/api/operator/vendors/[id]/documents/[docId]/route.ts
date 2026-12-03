/**
 * A vendor's verification document, for the operator reviewing it (T-806)
 * GET /api/operator/vendors/[id]/documents/[docId] - operators who can verify vendors (owner,
 *   admin); private and sandboxed like the vendor's own copy (documentResponse())
 */
import { handleRoute } from "@/server/http/errors";
import { requireOperator } from "@/server/auth/require-operator";
import { documentResponse, readDocument } from "@/server/vendors/vendor-documents";

interface RouteParams {
  params: Promise<{ id: string; docId: string }>;
}

export const GET = handleRoute(async (request, { params }: RouteParams) => {
  await requireOperator({ vendor: ["verify"] }, request.headers);
  const { id, docId } = await params;
  return documentResponse(await readDocument(id, docId));
});
