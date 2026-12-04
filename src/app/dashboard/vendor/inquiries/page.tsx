import type { Metadata } from "next";
import Link from "next/link";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import {
  vendorInquiryRepo,
  type VendorInquiryStatus,
} from "@/server/repositories/vendor-inquiry.repo";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { buttonClasses } from "@/components/ui/button";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { INQUIRY_STATUSES, inquiryStatusLabel } from "@/lib/vendor-inquiries";
import { formatEventDate, formatEventDateTime } from "@/lib/timezones";
import { vendorCountry } from "@/lib/vendor-countries";
import { cn } from "@/lib/utils";
import { InquiryActions } from "./inquiry-actions";

export const metadata: Metadata = { title: "Inquiries · Attendly" };

const TABS: { value: VendorInquiryStatus | undefined; label: string; param: string }[] = [
  ...INQUIRY_STATUSES.map(({ value, label }) => ({ value, label, param: value.toLowerCase() })),
  { value: undefined, label: "All", param: "all" },
];

/**
 * The vendor's inquiries (T-811): messages hosts sent from their page, newest first, by status.
 * Replies happen in email or WhatsApp; this is where the vendor keeps track
 */
export default async function VendorInquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { profile } = await requireVendorProfile();
  const params = await searchParams;
  const tab = TABS.find(({ param }) => param === params.status) ?? TABS[0]!;
  const [result, counts] = await Promise.all([
    vendorInquiryRepo.list(profile.id, tab.value, Number(params.page) || 1),
    vendorInquiryRepo.counts(profile.id),
  ]);
  const timeZone = vendorCountry(profile.country)?.timeZone ?? "UTC";
  const href = (param: string, page = 1) =>
    `/dashboard/vendor/inquiries?status=${param}${page > 1 ? `&page=${page}` : ""}`;
  const total = counts.NEW + counts.REPLIED + counts.ARCHIVED;

  return (
    <main className="px-6 pt-12 pb-18">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-mono text-[13px] text-slate">
          VENDOR · {categoryLabel(profile.category).toUpperCase()} ·{" "}
          {regionName(profile.country, profile.region).toUpperCase()}
        </p>
        <h1 className="mt-2 font-display text-[clamp(2.75rem,6vw,4.5rem)] leading-none font-extrabold tracking-tight break-words">
          {profile.businessName}
        </h1>
        <div className="mt-6">
          <VendorNav />
        </div>

        <div className="mt-8 max-w-[860px]">
          <nav aria-label="Inquiry status" className="flex flex-wrap gap-2">
            {TABS.map(({ value, label, param }) => (
              <Link
                key={param}
                href={href(param)}
                aria-current={tab.param === param ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 font-semibold",
                  tab.param === param ? "border-ink bg-ink text-paper" : "border-line bg-card",
                )}
              >
                {label}
                <span className="font-mono text-xs">{value ? counts[value] : total}</span>
              </Link>
            ))}
          </nav>

          {result.inquiries.length === 0 ? (
            <div className="mt-5 rounded-[22px] bg-card p-6">
              <p className="font-semibold">
                {total === 0 ? "No inquiries yet." : `No ${tab.label.toLowerCase()} inquiries.`}
              </p>
              {total === 0 && (
                <p className="mt-1 text-slate">
                  {profile.status === "PUBLISHED"
                    ? "Hosts can send you one from your page. They arrive by email too."
                    : "Hosts can send you one once your page is published."}
                </p>
              )}
            </div>
          ) : (
            <ol className="mt-5 grid gap-4">
              {result.inquiries.map((inquiry) => (
                <li key={inquiry.id}>
                  <article
                    aria-labelledby={`inquiry-${inquiry.id}`}
                    className={cn(
                      "rounded-[22px] bg-card p-6",
                      inquiry.status === "NEW" && "border-[1.5px] border-ink",
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2
                          id={`inquiry-${inquiry.id}`}
                          className="font-display text-2xl font-extrabold tracking-tight break-words"
                        >
                          {inquiry.name}
                        </h2>
                        <p className="mt-1 text-[15px] break-all">
                          <a href={`mailto:${inquiry.email}`} className="underline">
                            {inquiry.email}
                          </a>
                          {inquiry.phone && (
                            <>
                              {" · "}
                              <a
                                href={`https://wa.me/${inquiry.phone.replace(/\D/g, "")}`}
                                target="_blank"
                                rel="noopener"
                                className="underline"
                              >
                                WhatsApp {inquiry.phone}
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="text-right">
                        <span
                          className={cn(
                            "rounded-full px-3 py-1 text-sm font-semibold",
                            inquiry.status === "NEW" ? "bg-ember text-ink" : "bg-sand text-ink",
                          )}
                        >
                          {inquiryStatusLabel(inquiry.status)}
                        </span>
                        <p className="mt-2 font-mono text-xs text-slate">
                          {formatEventDateTime(inquiry.createdAt, timeZone)}
                        </p>
                      </div>
                    </div>

                    {(inquiry.eventDate || inquiry.venue || inquiry.guests) && (
                      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
                        {inquiry.eventDate && (
                          <div className="flex gap-1.5">
                            <dt className="text-slate">Date</dt>
                            <dd className="font-semibold">
                              {formatEventDate(inquiry.eventDate, "UTC")}
                            </dd>
                          </div>
                        )}
                        {inquiry.venue && (
                          <div className="flex gap-1.5">
                            <dt className="text-slate">Venue</dt>
                            <dd className="font-semibold">{inquiry.venue}</dd>
                          </div>
                        )}
                        {inquiry.guests && (
                          <div className="flex gap-1.5">
                            <dt className="text-slate">Guests</dt>
                            <dd className="font-semibold">About {inquiry.guests}</dd>
                          </div>
                        )}
                        {inquiry.eventId && (
                          <div className="flex gap-1.5">
                            <dt className="sr-only">Source</dt>
                            <dd className="text-slate">An event planned on Attendly</dd>
                          </div>
                        )}
                      </dl>
                    )}
                    <p className="mt-4 whitespace-pre-line">{inquiry.message}</p>

                    <InquiryActions
                      id={inquiry.id}
                      status={inquiry.status}
                      hasDate={inquiry.eventDate !== null}
                      inCalendar={inquiry.booking !== null}
                    />
                  </article>
                </li>
              ))}
            </ol>
          )}

          {result.pageCount > 1 && (
            <nav aria-label="Pages" className="mt-6 flex items-center gap-3 text-[15px]">
              {result.page > 1 && (
                <Link
                  href={href(tab.param, result.page - 1)}
                  className={buttonClasses({ variant: "outline", size: "sm" })}
                >
                  Previous
                </Link>
              )}
              <span className="text-slate">
                Page {result.page} of {result.pageCount}
              </span>
              {result.page < result.pageCount && (
                <Link
                  href={href(tab.param, result.page + 1)}
                  className={buttonClasses({ variant: "outline", size: "sm" })}
                >
                  Next
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </main>
  );
}
