import type { Metadata } from "next";
import Link from "next/link";
import { requireOperator } from "@/server/auth/require-operator";
import { vendorDocumentRepo, type DocumentInfo } from "@/server/repositories/vendor-document.repo";
import { REJECTION_REASON_MAX } from "@/server/vendors/vendor-review";
import { VendorReviewForms } from "@/components/operator/vendor-review-forms";
import { roleHasPermission } from "@/lib/operator-roles";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName, vendorCountry } from "@/lib/vendor-countries";
import {
  DOCUMENT_RETENTION_DAYS,
  documentKindLabel,
  missingDocuments,
} from "@/lib/vendor-documents";
import { formatDate } from "@/lib/utils";
import { approveVendor, rejectVendor } from "./actions";

export const metadata: Metadata = { title: "Verifications · Operator console" };

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * The verification queue (T-806): every profile under review, oldest submission first, with
 * its documents inline. Approve or reject; both are audited and emailed to the vendor. Only
 * operators who can verify (owners, admins) see it: the documents are identity documents
 */
export default async function VerificationsPage() {
  const operator = await requireOperator({ vendor: ["verify"] });
  const canOpenUsers = roleHasPermission(operator.role, { user: ["get"] });
  const now = new Date();
  const [queue, overdue] = await Promise.all([
    vendorDocumentRepo.queue(),
    vendorDocumentRepo.countExpired(now, DOCUMENT_RETENTION_DAYS),
  ]);

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">
        Verifications
      </h1>
      <p className="mt-2 text-slate">
        {queue.length === 0
          ? "Nobody is waiting for review."
          : `${queue.length} waiting, oldest first. Check each document against the profile, and a registered business's number on CAC's public search.`}
      </p>
      {overdue > 0 && (
        <p
          role="status"
          className="mt-3 max-w-[720px] rounded-2xl border-[1.5px] border-ember bg-card p-4"
        >
          {overdue} reviewed {overdue === 1 ? "document is" : "documents are"} past the{" "}
          {DOCUMENT_RETENTION_DAYS} days we keep them. Run{" "}
          <code className="font-mono text-[15px]">npm run vendors:purge-documents</code> to delete
          them.
        </p>
      )}

      <ol className="mt-6 grid max-w-[960px] gap-4">
        {queue.map(({ profile, owner, documents }) => {
          const underReview = documents.filter((doc) => !doc.reviewedAt);
          const earlier = documents.filter((doc) => doc.reviewedAt);
          const missing = missingDocuments(profile.country, profile.businessKind, documents);
          const rules = vendorCountry(profile.country)?.businessKinds[profile.businessKind];
          const own = owner.id === operator.user.id;
          const docLink = (doc: DocumentInfo) =>
            `/api/operator/vendors/${profile.id}/documents/${doc.id}`;
          const label = (doc: DocumentInfo) =>
            documentKindLabel(profile.country, profile.businessKind, doc.kind);

          return (
            <li key={profile.id}>
              <article
                aria-labelledby={`vendor-${profile.id}`}
                className="flex flex-col gap-4 rounded-2xl border-[1.5px] border-line bg-card p-5"
              >
                <header>
                  <p className="font-mono text-[13px] text-slate">
                    {categoryLabel(profile.category).toUpperCase()} ·{" "}
                    {regionName(profile.country, profile.region).toUpperCase()} ·{" "}
                    {(rules?.label ?? profile.businessKind).toUpperCase()}
                  </p>
                  <h2
                    id={`vendor-${profile.id}`}
                    className="mt-1 font-display text-2xl font-extrabold tracking-tight break-words"
                  >
                    {profile.businessName}
                  </h2>
                  <p className="mt-1 text-[15px] text-slate">
                    {profile.submittedAt
                      ? `Submitted ${formatDate(profile.submittedAt)}`
                      : "Submitted before submissions were dated"}
                    {profile.verifiedAt &&
                      ` · verified before, on ${formatDate(profile.verifiedAt)}; back after a change to its business details`}
                    {" · "}
                    {canOpenUsers ? (
                      <Link href={`/dashboard/operator/users/${owner.id}`} className="underline">
                        {owner.email}
                      </Link>
                    ) : (
                      owner.email
                    )}
                  </p>
                </header>

                {rules?.registrationNumber && (
                  <p>
                    <span className="font-semibold">{rules.registrationNumber.label}:</span>{" "}
                    {profile.registrationNumber ? (
                      <span className="font-mono">{profile.registrationNumber}</span>
                    ) : (
                      <span className="text-danger">none given</span>
                    )}
                  </p>
                )}

                {missing.length > 0 && (
                  <p className="text-danger">
                    Missing:{" "}
                    {missing
                      .map((kind) => documentKindLabel(profile.country, profile.businessKind, kind))
                      .join(", ")}
                    . Reject and ask for {missing.length === 1 ? "it" : "them"}.
                  </p>
                )}

                {underReview.length > 0 && (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {underReview.map((doc) => (
                      <li key={doc.id} className="rounded-xl bg-paper p-3">
                        <p className="font-semibold">{label(doc)}</p>
                        <p className="text-sm text-slate">
                          {doc.contentType === "application/pdf" ? "PDF" : "Photo"} ·{" "}
                          {sizeLabel(doc.size)} · uploaded {formatDate(doc.createdAt)}
                        </p>
                        {doc.contentType === "application/pdf" ? (
                          <a
                            href={docLink(doc)}
                            className="mt-1 inline-flex min-h-11 items-center font-semibold underline"
                          >
                            Download PDF
                          </a>
                        ) : (
                          <a
                            href={docLink(doc)}
                            target="_blank"
                            rel="noopener"
                            className="mt-2 block"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- a private document, never optimised or cached */}
                            <img
                              src={docLink(doc)}
                              alt={`${label(doc)} uploaded by ${profile.businessName}`}
                              loading="lazy"
                              className="max-h-72 w-full rounded-lg bg-card object-contain"
                            />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {earlier.length > 0 && (
                  <p className="text-sm text-slate">
                    Also {earlier.length} {earlier.length === 1 ? "document" : "documents"} from an
                    earlier review, deleted {DOCUMENT_RETENTION_DAYS} days after it.
                  </p>
                )}

                {own ? (
                  <p className="border-t-[1.5px] border-line pt-4 font-semibold">
                    This is your own business. Another operator must review it.
                  </p>
                ) : (
                  <VendorReviewForms
                    vendorId={profile.id}
                    businessName={profile.businessName}
                    approve={approveVendor.bind(null, profile.id)}
                    reject={rejectVendor.bind(null, profile.id)}
                    maxReason={REJECTION_REASON_MAX}
                  />
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </>
  );
}
