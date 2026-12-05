import type { Metadata } from "next";
import Link from "next/link";
import { requireOperator } from "@/server/auth/require-operator";
import { REPORTS_PAGE_SIZE, reportRepo, type ReportRow } from "@/server/repositories/report.repo";
import { ReportDecisionForm } from "@/components/operator/report-decision-form";
import { buttonClasses } from "@/components/ui/button";
import { VENDOR_STATUS_LABELS } from "@/components/vendor/vendor-steps";
import { roleHasPermission } from "@/lib/operator-roles";
import {
  REPORT_RESOLUTION_MAX,
  REPORT_STATUS_LABELS,
  reportReasonLabel,
  type ReportStatusValue,
} from "@/lib/vendor-reports";
import { cn, formatDate } from "@/lib/utils";
import { decideReport } from "./actions";

export const metadata: Metadata = { title: "Reports · Operator console" };

const STATUSES = Object.keys(REPORT_STATUS_LABELS) as ReportStatusValue[];
const BASE = "/dashboard/operator/reports";

/**
 * The reports queue (T-707): reports from "Report this listing" and "Report this review"
 * (T-817d), new ones oldest first. Each links to the vendor, where suspending lives, and is
 * resolved or dismissed here with a note; a review report can also be resolved by hiding the
 * review (owners and admins). All audited, and the reporter is emailed. `?id=` shows one report
 * (the audit trail and staff emails link to it), `?vendor=` every report about one vendor's
 * listing and reviews
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; id?: string; vendor?: string; page?: string }>;
}) {
  const operator = await requireOperator({ report: ["read"] });
  const canResolve = roleHasPermission(operator.role, { report: ["resolve"] });
  const canSuspend = roleHasPermission(operator.role, { vendor: ["suspend"] });
  const params = await searchParams;
  const id = params.id || undefined;
  const vendorId = params.vendor || undefined;
  const status = id ? undefined : (STATUSES.find((value) => value === params.status) ?? "NEW");
  const page = Math.max(1, Number(params.page) || 1);

  const [{ rows, total }, newCount] = await Promise.all([
    reportRepo.list({ id, status, vendorId, page }),
    reportRepo.countNew(),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / REPORTS_PAGE_SIZE));

  const href = (query: { status?: ReportStatusValue | undefined; page?: number }) => {
    const search = new URLSearchParams({
      ...(query.status && query.status !== "NEW" ? { status: query.status } : {}),
      ...(vendorId ? { vendor: vendorId } : {}),
      ...(query.page && query.page > 1 ? { page: String(query.page) } : {}),
    });
    return search.size ? `${BASE}?${search}` : BASE;
  };

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">Reports</h1>
      <p className="mt-2 max-w-[640px] text-slate">
        Listings and reviews people flagged from a vendor&apos;s page. Open the vendor to suspend or
        revoke them, or hide a reported review, then resolve the report; dismiss it when nothing is
        wrong. Either way the reporter, if they left an email, hears that it was looked at.
      </p>

      {id || vendorId ? (
        <p className="mt-4">
          <Link href={BASE} className="inline-flex min-h-11 items-center font-medium">
            ← Every new report
          </Link>
        </p>
      ) : (
        <nav aria-label="Report status" className="mt-4 flex flex-wrap gap-2">
          {STATUSES.map((value) => (
            <Link
              key={value}
              href={href({ status: value })}
              aria-current={value === status ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border-[1.5px] px-4 text-[15px] font-semibold",
                value === status ? "border-ink bg-ink text-paper" : "border-line bg-card",
              )}
            >
              {REPORT_STATUS_LABELS[value]}
              {value === "NEW" && newCount > 0 && ` (${newCount})`}
            </Link>
          ))}
        </nav>
      )}

      {rows.length === 0 ? (
        <p className="mt-6 text-slate">
          {id
            ? "There's no such report."
            : status === "NEW"
              ? "No new reports. Nothing to do."
              : `No ${REPORT_STATUS_LABELS[status ?? "NEW"].toLowerCase()} reports yet.`}
        </p>
      ) : (
        <ol className="mt-6 grid max-w-[880px] gap-4">
          {rows.map((report) => (
            <li key={report.id}>
              <ReportCard
                report={report}
                ownBusiness={report.target?.ownerId === operator.user.id}
                canResolve={canResolve}
                canSuspend={canSuspend}
              />
            </li>
          ))}
        </ol>
      )}

      {pageCount > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center gap-3 text-[15px]">
          {page > 1 && (
            <Link
              href={href({ status, page: page - 1 })}
              className={buttonClasses({ variant: "outline", size: "sm" })}
            >
              Previous
            </Link>
          )}
          <span className="text-slate">
            Page {page} of {pageCount}
          </span>
          {page < pageCount && (
            <Link
              href={href({ status, page: page + 1 })}
              className={buttonClasses({ variant: "outline", size: "sm" })}
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

function ReportCard({
  report,
  ownBusiness,
  canResolve,
  canSuspend,
}: {
  report: ReportRow;
  ownBusiness: boolean;
  canResolve: boolean;
  canSuspend: boolean;
}) {
  const { target } = report;
  const others = report.openAboutTarget - (report.status === "NEW" ? 1 : 0);

  return (
    <article
      aria-labelledby={`report-${report.id}`}
      className="flex flex-col gap-3 rounded-2xl border-[1.5px] border-line bg-card p-5"
    >
      <header>
        <p className="font-mono text-[13px] text-slate">
          {REPORT_STATUS_LABELS[report.status].toUpperCase()} · REPORTED{" "}
          {formatDate(report.createdAt).toUpperCase()}
        </p>
        <h2
          id={`report-${report.id}`}
          className="mt-1 font-display text-2xl font-extrabold tracking-tight break-words"
        >
          {report.targetType === "REVIEW" && "Review of "}
          {target ? target.businessName : "A deleted listing"}
        </h2>
        {target && (
          <p className="mt-1 text-[15px] text-slate">
            {VENDOR_STATUS_LABELS[target.status]} ·{" "}
            <Link href={`/dashboard/operator/vendors/${target.id}`} className="underline">
              {canSuspend ? "Open the vendor to suspend or revoke" : "Open the vendor"}
            </Link>{" "}
            ·{" "}
            <Link href={`/vendors/${target.slug}`} className="underline">
              Their page
            </Link>
            {others > 0 && (
              <>
                {" · "}
                <Link href={`${BASE}?vendor=${target.id}`} className="underline">
                  {others} other new {others === 1 ? "report" : "reports"} about{" "}
                  {report.targetType === "REVIEW" ? "this review" : "them"}
                </Link>
              </>
            )}
          </p>
        )}
      </header>

      {report.targetType === "REVIEW" && (
        <ReviewQuote report={report} vendorId={target?.id ?? null} />
      )}

      <div>
        <p className="font-semibold">{reportReasonLabel(report.reason)}</p>
        <p className="mt-1 whitespace-pre-line break-words">{report.details}</p>
        <p className="mt-2 text-[15px] text-slate">
          {report.reporterEmail ? (
            <>
              From{" "}
              <a href={`mailto:${report.reporterEmail}`} className="underline">
                {report.reporterEmail}
              </a>
            </>
          ) : (
            "Reported without an email address"
          )}
        </p>
      </div>

      {report.status !== "NEW" && (
        <div className="rounded-xl bg-paper p-3">
          <p className="text-sm text-slate">
            {REPORT_STATUS_LABELS[report.status]}
            {report.decidedAt && ` ${formatDate(report.decidedAt)}`}
            {report.decidedBy && ` by ${report.decidedBy}`}
          </p>
          <p className="mt-1 whitespace-pre-line break-words">{report.resolution}</p>
        </div>
      )}

      {report.status === "NEW" &&
        canResolve &&
        (ownBusiness ? (
          <p className="border-t-[1.5px] border-line pt-4 font-semibold">
            This report is about your own business. Another operator must decide it.
          </p>
        ) : (
          <ReportDecisionForm
            reportId={report.id}
            action={decideReport.bind(null, report.id)}
            maxResolution={REPORT_RESOLUTION_MAX}
            // Hiding a reported review that's still visible (T-817d)
            canHideReview={
              canSuspend && report.review !== null && report.review.hiddenReason === null
            }
          />
        ))}
    </article>
  );
}

// The reported review as it is now (T-817d), with a link to it on the vendor's console page
function ReviewQuote({ report, vendorId }: { report: ReportRow; vendorId: string | null }) {
  const { review } = report;
  if (!review) return <p className="text-slate">The review was deleted.</p>;
  return (
    <figure className="rounded-xl bg-paper p-3">
      <p className="font-mono text-[15px]">
        <span aria-hidden>{"★".repeat(review.rating)}</span>
        <span className="sr-only">{review.rating} out of 5</span>
        {review.hiddenReason !== null && (
          <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-xs text-paper">Hidden</span>
        )}
      </p>
      <blockquote className="mt-1 whitespace-pre-line break-words">{review.text}</blockquote>
      <figcaption className="mt-1 text-sm text-slate">
        {review.authorName}, {formatDate(review.createdAt)}
        {review.hiddenReason !== null && ` · hidden: ${review.hiddenReason}`}
        {vendorId && (
          <>
            {" · "}
            <Link
              href={`/dashboard/operator/vendors/${vendorId}#review-${review.id}`}
              className="underline"
            >
              See it with their other reviews
            </Link>
          </>
        )}
      </figcaption>
    </figure>
  );
}
