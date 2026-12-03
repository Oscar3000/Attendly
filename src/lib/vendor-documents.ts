/**
 * Verification documents (T-806, docs/decisions/vendors.md section 3): limits, labels, what a
 * submission needs, and when a vendor may change them. Shared by the verification page and the
 * server, which enforces them. Shared with the client, so it doesn't import @prisma/client
 */
import type { VendorStatus } from "@prisma/client";
import {
  requiredDocuments,
  type VendorBusinessKind,
  type VendorDocumentKind,
} from "./vendor-countries";

export const MAX_DOCUMENTS = 6;
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
// Reviewed documents are deleted this long after the decision
export const DOCUMENT_RETENTION_DAYS = 30;

export const OTHER_DOCUMENT = {
  label: "Something else",
  hint: "A second page, a letter, anything that helps us check. It doesn't replace a required document.",
};

export const documentKindLabel = (
  country: string,
  kind: VendorBusinessKind,
  documentKind: VendorDocumentKind,
): string =>
  documentKind === "OTHER"
    ? "Other document"
    : (requiredDocuments(country, kind).find((doc) => doc.kind === documentKind)?.label ??
      documentKind);

export interface DocumentSummary {
  kind: VendorDocumentKind;
  // Set once an operator decided on the submission it was part of
  reviewedAt: Date | string | null;
}

/**
 * The required kinds with no document under review yet. A document counts while unreviewed:
 * after a rejection, the vendor uploads again (docs/decisions/vendors.md)
 */
export function missingDocuments(
  country: string,
  kind: VendorBusinessKind,
  documents: readonly DocumentSummary[],
): VendorDocumentKind[] {
  const provided = new Set(documents.filter((doc) => !doc.reviewedAt).map((doc) => doc.kind));
  return requiredDocuments(country, kind)
    .map((doc) => doc.kind)
    .filter((required) => !provided.has(required));
}

// A draft or a rejected profile is sent for review by its vendor
export const canSubmitForReview = (status: VendorStatus): boolean =>
  status === "DRAFT" || status === "REJECTED";

// Uploads also while under review: a profile sent back by a reviewed change needs new ones
export const canUploadDocuments = (status: VendorStatus): boolean =>
  canSubmitForReview(status) || status === "PENDING_REVIEW";

// Never while under review: an operator mustn't lose a document mid-check
export const canDeleteDocuments = canSubmitForReview;
