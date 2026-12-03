"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { VendorStatus } from "@prisma/client";
import { cn, formatDate } from "@/lib/utils";
import {
  requiredDocuments,
  vendorCountry,
  type VendorBusinessKind,
  type VendorDocumentKind,
} from "@/lib/vendor-countries";
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_RETENTION_DAYS,
  MAX_DOCUMENTS,
  OTHER_DOCUMENT,
  canDeleteDocuments,
  canSubmitForReview,
  canUploadDocuments,
  missingDocuments,
} from "@/lib/vendor-documents";
import { needsRegistrationNumber } from "@/lib/vendor-profile";
import {
  useDeleteVendorDocumentMutation,
  useSubmitForVerificationMutation,
  useUploadVendorDocumentMutation,
  type VendorDocumentInfo,
} from "@/store/vendorApi";
import { fieldErrorsFrom } from "@/components/events/event-form";
import { Button, buttonClasses } from "@/components/ui/button";

const smallButton = buttonClasses({ variant: "outline", size: "sm" });

interface VerificationProfile {
  status: VendorStatus;
  country: string;
  businessKind: VendorBusinessKind;
  registrationNumber: string | null;
  rejectionReason: string | null;
  verifiedAt: string | null;
}

const errorMessage = (error: unknown, fallback: string) =>
  fieldErrorsFrom<"file" | "kind">(error)?.file ??
  fieldErrorsFrom<"file" | "kind">(error)?.kind ??
  (error as { data?: { error?: string } }).data?.error ??
  fallback;

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// The status, in a sentence or two, above the documents
function StatusNote({ profile }: { profile: VerificationProfile }) {
  switch (profile.status) {
    case "REJECTED":
      return (
        <div role="alert" className="rounded-[22px] border-[1.5px] border-ember bg-card p-6">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">
            We couldn&apos;t verify your business
          </h2>
          {profile.rejectionReason && (
            <p className="mt-2">
              Our reviewer wrote: <q className="font-semibold">{profile.rejectionReason}</q>
            </p>
          )}
          <p className="mt-2 text-slate">
            Fix what they asked for, upload your documents again and resubmit.
          </p>
        </div>
      );
    case "PENDING_REVIEW":
      return (
        <div className="rounded-[22px] bg-card p-6">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">Under review</h2>
          <p className="mt-2">
            We&apos;re checking your business and will email you when it&apos;s done, usually within
            two working days. You can still add a document if something&apos;s missing.
          </p>
        </div>
      );
    case "VERIFIED":
    case "PUBLISHED":
      return (
        <div className="rounded-[22px] bg-lime p-6 text-ink">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">Verified</h2>
          <p className="mt-2">
            {profile.verifiedAt
              ? `We verified your business on ${formatDate(new Date(profile.verifiedAt))}.`
              : "We verified your business."}{" "}
            Changing your business name, type or registration number sends it back for review.
          </p>
        </div>
      );
    case "SUSPENDED":
      return (
        <div className="rounded-[22px] border-[1.5px] border-ember bg-card p-6">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">Suspended</h2>
          <p className="mt-2">Your listing is suspended. Contact us to find out why.</p>
        </div>
      );
    case "DRAFT":
      return null;
  }
}

/**
 * The documents a business must provide, uploads and Submit for review (T-806). Each upload or
 * delete saves straight away; Submit sends what's there to the operators
 */
export function VerificationPanel({
  profile: initialProfile,
  initialDocuments,
}: {
  profile: VerificationProfile;
  initialDocuments: VendorDocumentInfo[];
}) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [documents, setDocuments] = useState(initialDocuments);
  const [busyKind, setBusyKind] = useState<VendorDocumentKind | "delete" | "submit">();
  const [error, setError] = useState<{ kind?: VendorDocumentKind; message: string }>();
  const [status, setStatus] = useState<string>();
  const [upload] = useUploadVendorDocumentMutation();
  const [remove] = useDeleteVendorDocumentMutation();
  const [submit] = useSubmitForVerificationMutation();

  const country = vendorCountry(profile.country);
  const rules = country?.businessKinds[profile.businessKind];
  const required = requiredDocuments(profile.country, profile.businessKind);
  const missing = missingDocuments(profile.country, profile.businessKind, documents);
  const needsNumber = needsRegistrationNumber(profile) && !profile.registrationNumber;
  const uploadable = canUploadDocuments(profile.status);
  const deletable = canDeleteDocuments(profile.status);
  const full = documents.length >= MAX_DOCUMENTS;
  const busy = busyKind !== undefined;

  const handleFile = async (kind: VendorDocumentKind, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyKind(kind);
    setError(undefined);
    setStatus(undefined);
    try {
      setDocuments((await upload({ kind, file }).unwrap()).documents);
      setStatus("Document uploaded.");
    } catch (caught) {
      setError({
        kind,
        message: errorMessage(caught, "Couldn't upload the document. Please try again."),
      });
    } finally {
      setBusyKind(undefined);
    }
  };

  const handleDelete = async (document: VendorDocumentInfo) => {
    if (!window.confirm("Delete this document? This can't be undone.")) return;
    setBusyKind("delete");
    setError(undefined);
    setStatus(undefined);
    try {
      setDocuments((await remove(document.id).unwrap()).documents);
      setStatus("Document deleted.");
    } catch (caught) {
      setError({
        message: errorMessage(caught, "Couldn't delete the document. Please try again."),
      });
    } finally {
      setBusyKind(undefined);
    }
  };

  const handleSubmit = async () => {
    setBusyKind("submit");
    setError(undefined);
    setStatus(undefined);
    try {
      const { vendor } = await submit().unwrap();
      setProfile((prev) => ({ ...prev, status: vendor.status, rejectionReason: null }));
      // Under review now: what was there is what's being checked
      setStatus("Submitted. We'll email you when we've checked your business.");
      router.refresh();
    } catch (caught) {
      const missingList = (caught as { data?: { details?: { missing?: string[] } } }).data?.details
        ?.missing;
      setError({
        message: missingList?.length
          ? `Still needed: ${missingList.join(", ")}.`
          : errorMessage(caught, "Couldn't submit. Please try again."),
      });
    } finally {
      setBusyKind(undefined);
    }
  };

  // One kind of document: what counts, what's uploaded, and the upload button
  const documentGroup = (
    kind: VendorDocumentKind,
    label: string,
    hint: string,
    isRequired: boolean,
  ) => {
    const ofKind = documents.filter((doc) => doc.kind === kind);
    const provided = isRequired && !missing.includes(kind);
    const inputId = `upload-${kind}`;
    return (
      <li key={kind} className="rounded-[18px] border-[1.5px] border-line p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold">
              {label}
              {isRequired && (
                <span
                  className={cn(
                    "ml-2 rounded-full px-2.5 py-0.5 text-sm",
                    provided ? "bg-lime text-ink" : "bg-sand text-ink",
                  )}
                >
                  {provided ? "Provided" : "Required"}
                </span>
              )}
            </h3>
            <p id={`${inputId}-hint`} className="mt-0.5 text-[15px] text-slate">
              {hint}
            </p>
          </div>
          {uploadable && !full && (
            <label
              className={cn(
                smallButton,
                "cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
                busy && "pointer-events-none opacity-50",
              )}
            >
              {busyKind === kind ? "Uploading…" : ofKind.length ? "Add another" : "Upload"}
              <span className="sr-only"> {label.toLowerCase()}</span>
              <input
                id={inputId}
                type="file"
                accept={DOCUMENT_ACCEPT}
                onChange={(e) => void handleFile(kind, e)}
                disabled={busy}
                aria-describedby={`${inputId}-hint ${inputId}-error`}
                className="sr-only"
              />
            </label>
          )}
        </div>
        {ofKind.length > 0 && (
          <ul className="mt-3 grid gap-2">
            {ofKind.map((doc) => (
              <li
                key={doc.id}
                className={cn(
                  "flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]",
                  doc.reviewedAt && "text-slate",
                )}
              >
                <span>
                  {doc.contentType === "application/pdf" ? "PDF" : "Photo"} · {sizeLabel(doc.size)}{" "}
                  · uploaded {formatDate(new Date(doc.createdAt))}
                  {doc.reviewedAt && " · reviewed, doesn't count towards a new submission"}
                </span>
                <a
                  href={`/api/vendor/documents/${doc.id}`}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex min-h-11 items-center font-semibold underline"
                >
                  {doc.contentType === "application/pdf" ? "Download" : "View"}
                </a>
                {deletable && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(doc)}
                    disabled={busy}
                    className="inline-flex min-h-11 items-center font-semibold text-danger underline disabled:opacity-50"
                  >
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p id={`${inputId}-error`} role="alert" className="mt-1 text-sm text-danger empty:hidden">
          {error?.kind === kind ? error.message : ""}
        </p>
      </li>
    );
  };

  return (
    <div className="mt-8 grid max-w-[860px] gap-4">
      <StatusNote profile={profile} />

      <section aria-labelledby="documents-heading" className="rounded-[22px] bg-card p-6">
        <h2 id="documents-heading" className="font-display text-2xl font-extrabold tracking-tight">
          {rules ? `Documents for a ${rules.label.toLowerCase()}` : "Documents"}
        </h2>
        <p className="mt-1 text-slate">
          Wrong business type?{" "}
          <Link href="/dashboard/vendor/profile" className="underline">
            Change it on your profile
          </Link>{" "}
          first. PDF, or a JPEG, PNG or WebP photo with every corner visible; up to 5 MB each and{" "}
          {MAX_DOCUMENTS} at a time.
        </p>

        <ul className="mt-4 grid gap-3">
          {required.map((doc) => documentGroup(doc.kind, doc.label, doc.hint, true))}
          {documentGroup("OTHER", OTHER_DOCUMENT.label, OTHER_DOCUMENT.hint, false)}
        </ul>
        {full && uploadable && (
          <p className="mt-3 text-[15px] text-slate">
            That&apos;s {MAX_DOCUMENTS} documents, the most at a time. Delete one to add another.
          </p>
        )}

        {rules?.registrationNumber && (
          <div className="mt-4 rounded-[18px] bg-paper p-4">
            <h3 className="font-semibold">{rules.registrationNumber.label}</h3>
            <p className="mt-0.5 text-[15px]">
              {profile.registrationNumber ? (
                <span className="font-mono">{profile.registrationNumber}</span>
              ) : (
                <>
                  Not added yet.{" "}
                  <Link href="/dashboard/vendor/profile" className="font-semibold underline">
                    Add it on your profile
                  </Link>
                  .
                </>
              )}{" "}
              We check it against the registry.
            </p>
          </div>
        )}

        <p className="mt-4 text-sm text-slate">
          Only Attendly&apos;s verification team sees your documents. They&apos;re never shown on
          your page, and we delete them {DOCUMENT_RETENTION_DAYS} days after our decision. See{" "}
          <Link href="/privacy#vendors" className="underline">
            the privacy policy
          </Link>
          .
        </p>
      </section>

      {canSubmitForReview(profile.status) && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            loading={busyKind === "submit"}
            disabled={busy || missing.length > 0 || needsNumber}
            onClick={() => void handleSubmit()}
          >
            Submit for review
          </Button>
          {(missing.length > 0 || needsNumber) && (
            <p className="text-[15px] text-slate">
              Upload every required document{needsNumber && " and add your registration number"} to
              submit.
            </p>
          )}
        </div>
      )}
      <p role="status" className="font-medium empty:hidden">
        {status}
      </p>
      <p role="alert" className="text-danger empty:hidden">
        {error && !error.kind ? error.message : ""}
      </p>
    </div>
  );
}
