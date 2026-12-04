import type { Metadata } from "next";
import Link from "next/link";
import { $Enums, type VendorStatus } from "@prisma/client";
import { requireOperator } from "@/server/auth/require-operator";
import { operatorVendorRepo } from "@/server/repositories/operator-vendor.repo";
import { VENDOR_STATUS_LABELS } from "@/components/vendor/vendor-steps";
import { buttonClasses } from "@/components/ui/button";
import { selectClass } from "@/components/events/event-form";
import { countryName, regionName } from "@/lib/vendor-countries";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Vendors · Operator console" };

const STATUSES = Object.values($Enums.VendorStatus) as VendorStatus[];

/**
 * Every vendor profile whatever its status (T-813), newest first, searchable by name, page
 * address or owner's email and filterable by status. Each opens its page, where an admin can
 * suspend, reinstate or revoke verification. A plain GET form, so a search is a shareable link
 */
export default async function OperatorVendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireOperator({ vendor: ["read"] });
  const { q = "", status: statusParam = "", page = "1" } = await searchParams;
  const status = STATUSES.find((value) => value === statusParam);
  const result = await operatorVendorRepo.search({ q, status, page: Number(page) || 1 });

  const pageHref = (target: number) => {
    const params = new URLSearchParams({
      ...(q ? { q } : {}),
      ...(status ? { status } : {}),
      page: String(target),
    });
    return `/dashboard/operator/vendors?${params}`;
  };

  return (
    <>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight">Vendors</h1>
      <form role="search" className="mt-4 flex max-w-[760px] flex-wrap gap-2">
        <label htmlFor="q" className="sr-only">
          Search by business, page address or owner&apos;s email
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Business, page address or owner's email"
          className="h-12 min-w-0 flex-[2_1_260px] rounded-full border-[1.5px] border-line bg-card px-[18px]"
        />
        <label htmlFor="status" className="sr-only">
          Status
        </label>
        <select
          id="status"
          name="status"
          defaultValue={status ?? ""}
          className={cn(selectClass, "h-12 flex-[1_1_160px] rounded-full")}
        >
          <option value="">Any status</option>
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {VENDOR_STATUS_LABELS[value]}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClasses({ variant: "secondary", size: "sm" })}>
          Search
        </button>
      </form>

      <p className="mt-4 text-[15px] text-slate" role="status">
        {result.total === 0
          ? q || status
            ? "No vendors match."
            : "No vendors yet."
          : `${result.total} ${result.total === 1 ? "vendor" : "vendors"}`}
      </p>

      {result.vendors.length > 0 && (
        <div className="mt-2 overflow-x-auto rounded-[20px] bg-card">
          <table className="w-full border-collapse text-left">
            <thead className="font-mono text-xs text-slate">
              <tr className="border-b-[1.5px] border-line">
                <th scope="col" className="px-4 py-3 font-medium">
                  Business
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Where
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Created
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Inquiries
                </th>
              </tr>
            </thead>
            <tbody>
              {result.vendors.map((vendor) => (
                <tr key={vendor.id} className="border-b-[1.5px] border-line last:border-0">
                  <td className="px-4 py-3">
                    <Link
                      href={`/dashboard/operator/vendors/${vendor.id}`}
                      className="font-semibold underline"
                    >
                      {vendor.businessName}
                    </Link>
                    <span className="block font-mono text-xs break-all text-slate">
                      {vendor.ownerEmail}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap",
                        vendor.status === "SUSPENDED"
                          ? "border-[1.5px] border-danger text-danger"
                          : vendor.status === "PUBLISHED"
                            ? "bg-lime text-ink"
                            : "bg-sand text-ink",
                      )}
                    >
                      {VENDOR_STATUS_LABELS[vendor.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[15px]">
                    {regionName(vendor.country, vendor.region)}, {countryName(vendor.country)}
                  </td>
                  <td className="px-4 py-3 text-[15px] whitespace-nowrap text-slate">
                    {formatDate(vendor.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{vendor.inquiries}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.pageCount > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center gap-3 text-[15px]">
          {result.page > 1 && (
            <Link
              href={pageHref(result.page - 1)}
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
              href={pageHref(result.page + 1)}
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
