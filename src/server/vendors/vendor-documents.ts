/**
 * A vendor's verification documents (T-806): upload, read, delete, and submitting the profile
 * for review. Images are re-encoded (no EXIF, so no location); PDFs are checked for their
 * header and kept as uploaded. Documents are private: they're sent only by
 * documentResponse(), to their owner and to operators, with headers that stop a hostile file
 * from running in our origin
 */
import "server-only";
import { $Enums, type VendorDocumentKind, type VendorStatus } from "@prisma/client";
import { requiredDocuments, type VendorBusinessKind } from "@/lib/vendor-countries";
import {
  MAX_DOCUMENTS,
  MAX_DOCUMENT_BYTES,
  canDeleteDocuments,
  canSubmitForReview,
  canUploadDocuments,
  missingDocuments,
} from "@/lib/vendor-documents";
import { needsRegistrationNumber } from "@/lib/vendor-profile";
import { BadRequestError, ConflictError, NotFoundError } from "@/server/http/errors";
import { InvalidImageError, reencodeImage } from "@/server/uploads/images";
import {
  vendorDocumentRepo,
  type DocumentFile,
  type DocumentInfo,
} from "@/server/repositories/vendor-document.repo";
import type { VendorProfile } from "@/server/repositories/vendor.repo";
import { notifyVerifiers } from "./vendor-emails";

const MAX_REQUEST_BYTES = MAX_DOCUMENT_BYTES + 64 * 1024;
const PDF = "application/pdf";
// Every status, for turning a rule (canUploadDocuments...) into the list the repository checks
const STATUSES = Object.values($Enums.VendorStatus) as VendorStatus[];

// The same shape as a zod 400, so the page shows it under the field
const fieldError = (field: "file" | "kind", message: string) =>
  new BadRequestError(message, { formErrors: [], fieldErrors: { [field]: [message] } });

// The kinds a vendor of this kind in this country may upload: the required ones and OTHER
export const uploadableKinds = (
  country: string,
  kind: VendorBusinessKind,
): VendorDocumentKind[] => [...requiredDocuments(country, kind).map((doc) => doc.kind), "OTHER"];

// A PDF as uploaded, or an image re-encoded as WebP (more detail kept than for photos)
async function documentBytes(file: Blob): Promise<{ bytes: Buffer; contentType: string }> {
  if (file.size === 0) throw fieldError("file", "Choose a file to upload");
  if (file.size > MAX_DOCUMENT_BYTES) throw fieldError("file", "Files must be 5 MB or smaller");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return { bytes, contentType: PDF };
  try {
    return {
      bytes: await reencodeImage(file, { maxWidth: 3000, quality: 90 }),
      contentType: "image/webp",
    };
  } catch (error) {
    if (error instanceof InvalidImageError) {
      throw fieldError("file", "Upload a PDF, or a JPEG, PNG or WebP photo");
    }
    throw error;
  }
}

export async function addDocument(profile: VendorProfile, request: Request): Promise<DocumentInfo> {
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) {
    throw fieldError("file", "Files must be 5 MB or smaller");
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new BadRequestError("Send the document as multipart/form-data");
  }
  const kind = form.get("kind");
  if (
    typeof kind !== "string" ||
    !uploadableKinds(profile.country, profile.businessKind).includes(kind as VendorDocumentKind)
  ) {
    throw fieldError("kind", "Choose which document this is");
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) throw fieldError("file", "Choose a file to upload");

  const result = await vendorDocumentRepo.add(
    profile.id,
    { kind: kind as VendorDocumentKind, ...(await documentBytes(file)) },
    {
      statuses: STATUSES.filter(canUploadDocuments),
      maxDocuments: MAX_DOCUMENTS,
    },
  );
  if (result.ok) return result.value;
  switch (result.reason) {
    case "too-many":
      throw fieldError(
        "file",
        `You have ${MAX_DOCUMENTS} documents, the most at a time. Delete one to add another.`,
      );
    case "status":
      throw new ConflictError("Your business is already verified, so there's nothing to upload");
    default:
      throw new NotFoundError("Vendor profile not found");
  }
}

export async function removeDocument(profile: VendorProfile, documentId: string): Promise<void> {
  const result = await vendorDocumentRepo.remove(
    profile.id,
    documentId,
    STATUSES.filter(canDeleteDocuments),
  );
  if (result.ok) return;
  if (result.reason === "status") {
    throw new ConflictError(
      profile.status === "PENDING_REVIEW"
        ? "We're checking your documents, so they can't be deleted until we've decided"
        : "Your business is verified, so its documents can't change",
    );
  }
  throw new NotFoundError("Document not found");
}

export async function readDocument(vendorId: string, documentId: string): Promise<DocumentFile> {
  const document = await vendorDocumentRepo.find(vendorId, documentId);
  if (!document) throw new NotFoundError("Document not found");
  return document;
}

/**
 * The document's bytes, never cached, never sniffed, sandboxed (no script, no same origin) and,
 * for a PDF, downloaded rather than opened in our origin
 */
export function documentResponse(document: DocumentFile): Response {
  const pdf = document.contentType === PDF;
  return new Response(new Uint8Array(document.bytes), {
    headers: {
      "Content-Type": document.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Content-Disposition": `${pdf ? "attachment" : "inline"}; filename="${document.kind.toLowerCase()}-${document.id.slice(0, 8)}.${pdf ? "pdf" : "webp"}"`,
    },
  });
}

// Why a profile can't be submitted yet; [] when it can
export function submissionGaps(
  profile: Pick<VendorProfile, "country" | "businessKind" | "registrationNumber">,
  documents: DocumentInfo[],
): string[] {
  const gaps = missingDocuments(profile.country, profile.businessKind, documents).map(
    (kind) =>
      requiredDocuments(profile.country, profile.businessKind).find((doc) => doc.kind === kind)!
        .label,
  );
  if (needsRegistrationNumber(profile) && !profile.registrationNumber) {
    gaps.unshift("Your registration number, on your profile");
  }
  return gaps;
}

// DRAFT or REJECTED -> PENDING_REVIEW, with every required document; the verifiers are told
export async function submitForReview(
  profile: VendorProfile,
  now = new Date(),
): Promise<VendorProfile> {
  let gaps: string[] = [];
  let status = profile.status;
  const result = await vendorDocumentRepo.submit(profile.id, now, (current, documents) => {
    status = current.status;
    gaps = submissionGaps(current, documents);
    return canSubmitForReview(current.status) && gaps.length === 0;
  });
  if (!result.ok) {
    if (result.reason === "missing") throw new NotFoundError("Vendor profile not found");
    if (!canSubmitForReview(status)) {
      throw new ConflictError(
        status === "PENDING_REVIEW"
          ? "Your business is already under review"
          : "Your business is already verified",
      );
    }
    throw new BadRequestError("Your verification isn't ready to submit", { missing: gaps });
  }
  await notifyVerifiers(result.value.businessName, "submitted");
  return result.value;
}
