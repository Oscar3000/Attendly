"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, buttonClasses } from "@/components/ui/button";
import { Toast } from "@/components/ui/toast";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { cn } from "@/lib/utils";
import {
  useAttachEventVendorMutation,
  useDetachEventVendorMutation,
  useGetEventVendorsQuery,
  useSearchVendorsQuery,
  useSetEventVendorRoleMutation,
  type AttachedVendorInfo,
} from "@/store/eventVendorApi";

const STATUS_CHIPS: Record<AttachedVendorInfo["status"], { label: string; className: string }> = {
  ACCEPTED: { label: "Confirmed", className: "border-lime bg-lime text-ink" },
  INVITED: { label: "Invited", className: "border-ink text-ink" },
  DECLINED: { label: "Declined", className: "border-sand bg-sand text-slate" },
};

const ROLE_MAX = 60;

// One attached vendor: their role at the event (saved when it changes), answer and removal
function AttachedRow({
  eventId,
  link,
  onMessage,
}: {
  eventId: string;
  link: AttachedVendorInfo;
  onMessage: (message: string) => void;
}) {
  const [role, setRole] = useState(link.role ?? "");
  const [saveRole, { isLoading: saving }] = useSetEventVendorRoleMutation();
  const [detach, { isLoading: removing }] = useDetachEventVendorMutation();
  const chip = STATUS_CHIPS[link.status];
  const roleId = `role-${link.id}`;

  const commitRole = async () => {
    if (role.trim() === (link.role ?? "")) return;
    try {
      await saveRole({ eventId, id: link.id, role }).unwrap();
      onMessage("Role saved.");
    } catch {
      onMessage("Couldn't save the role. Please try again.");
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove ${link.vendor.businessName} from this event? We'll let them know.`))
      return;
    try {
      await detach({ eventId, id: link.id }).unwrap();
      onMessage(`${link.vendor.businessName} removed.`);
    } catch {
      onMessage("Couldn't remove the vendor. Please try again.");
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-[20px] bg-card p-4">
      {link.vendor.coverImageId ? (
        // eslint-disable-next-line @next/next/no-img-element -- already resized server-side
        <img
          src={`/uploads/${link.vendor.coverImageId}.webp`}
          alt=""
          className="size-13 shrink-0 rounded-[14px] object-cover"
        />
      ) : (
        <span aria-hidden className="size-13 shrink-0 rounded-[14px] bg-sand" />
      )}
      <div className="min-w-0 flex-[1_1_200px]">
        <Link href={`/vendors/${link.vendor.slug}`} className="text-lg font-semibold underline">
          {link.vendor.businessName}
        </Link>
        <p className="text-sm text-slate">
          {categoryLabel(link.vendor.category)} ·{" "}
          {regionName(link.vendor.country, link.vendor.region)}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={roleId} className="text-[13px] font-semibold text-slate">
          Role at the event
        </label>
        <input
          id={roleId}
          value={role}
          maxLength={ROLE_MAX}
          placeholder="e.g. Photographer"
          disabled={saving}
          onChange={(e) => setRole(e.target.value)}
          onBlur={() => void commitRole()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commitRole();
            }
          }}
          className="h-11 w-[180px] rounded-xl border-[1.5px] border-line bg-card px-3"
        />
      </div>
      <span
        className={cn(
          "rounded-full border-[1.5px] px-3 py-1 text-[13px] font-semibold whitespace-nowrap",
          chip.className,
        )}
      >
        {chip.label}
      </span>
      {link.review === "open" && (
        <Link
          href={`/vendors/${link.vendor.slug}?event=${link.id}#reviews`}
          className={buttonClasses({ variant: "outline", size: "sm" })}
        >
          Write a review
        </Link>
      )}
      {link.review === "done" && <span className="text-sm text-slate">Reviewed</span>}
      <button
        type="button"
        onClick={() => void remove()}
        disabled={removing}
        aria-label={`Remove ${link.vendor.businessName}`}
        className="grid size-11 place-items-center rounded-full text-slate hover:text-danger"
      >
        <svg
          aria-hidden="true"
          className="size-[18px]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </li>
  );
}

/**
 * An event's vendors (T-812): who the host attached, their role and answer, and a search of the
 * directory to attach more. Attaching invites the vendor; they confirm or decline from their
 * calendar. Vendors see the event's date, venue and headcount, never the guest list
 */
export default function EventVendorsPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { data, isLoading, isError } = useGetEventVendorsQuery(eventId);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const search = useSearchVendorsQuery(query, { skip: query.length === 0 });
  const [attach, { isLoading: attaching, originalArgs }] = useAttachEventVendorMutation();
  const [toast, setToast] = useState<string | null>(null);

  const attached = data?.vendors ?? [];
  const attachedSlugs = new Set(attached.map(({ vendor }) => vendor.slug));

  const attachVendor = async (slug: string, businessName: string) => {
    try {
      await attach({ eventId, slug }).unwrap();
      setToast(`${businessName} invited. They'll confirm from their calendar.`);
    } catch (error) {
      const status = (error as { status?: number }).status;
      setToast(
        status === 409
          ? `${businessName} is already on this event.`
          : "Couldn't attach the vendor. Please try again.",
      );
    }
  };

  return (
    <main className="px-6 pt-6 pb-18">
      <div className="mx-auto grid max-w-[1200px] items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="your-vendors" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="your-vendors"
              className="font-display text-[28px] font-extrabold tracking-tight"
            >
              Your vendors
            </h2>
            <p className="font-mono text-[13px] text-slate">{attached.length} attached</p>
          </div>
          {isLoading ? (
            <p className="text-slate">Loading…</p>
          ) : isError ? (
            <p role="alert" className="text-danger">
              Couldn&apos;t load your vendors. Reload the page to try again.
            </p>
          ) : attached.length === 0 ? (
            <p className="rounded-[20px] border-2 border-dashed border-line bg-card px-6 py-10 text-center text-slate">
              No vendors attached yet. Find one in the directory.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {attached.map((link) => (
                <AttachedRow key={link.id} eventId={eventId} link={link} onMessage={setToast} />
              ))}
            </ul>
          )}
          <p className="mt-2 text-sm text-slate">
            An attached vendor sees this event&apos;s date, venue and how many guests have
            confirmed. They never see your guest list.
          </p>
        </section>

        <section
          aria-labelledby="add-vendor"
          className="flex flex-col gap-3.5 rounded-[24px] bg-ink p-7 text-paper"
        >
          <h2 id="add-vendor" className="font-display text-[26px] font-extrabold tracking-tight">
            Add a vendor
          </h2>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(draft.trim());
            }}
            className="flex gap-2"
          >
            <label className="flex-1">
              <span className="sr-only">Search the directory</span>
              <input
                type="search"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Name, specialty or area"
                className="h-13 w-full rounded-full bg-card px-5 text-ink"
              />
            </label>
            <Button type="submit" variant="light">
              Search
            </Button>
          </form>

          {query && (
            <div aria-live="polite">
              {search.isFetching ? (
                <p className="text-mist">Searching…</p>
              ) : (search.data?.vendors ?? []).length === 0 ? (
                <p className="text-mist">No vendors match “{query}”.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {search.data!.vendors.map((vendor) => {
                    const on = attachedSlugs.has(vendor.slug);
                    return (
                      <li
                        key={vendor.id}
                        className="flex items-center gap-3 rounded-2xl bg-graphite p-3"
                      >
                        {vendor.coverImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- already resized server-side
                          <img
                            src={vendor.coverImageUrl}
                            alt=""
                            className="size-10 shrink-0 rounded-[10px] object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden
                            className="size-10 shrink-0 rounded-[10px] bg-sand/20"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{vendor.businessName}</p>
                          <p className="text-[13px] text-mist">
                            {categoryLabel(vendor.category)} ·{" "}
                            {regionName(vendor.country, vendor.region)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={on ? "ghost" : "admit"}
                          disabled={on}
                          loading={attaching && originalArgs?.slug === vendor.slug}
                          onClick={() => void attachVendor(vendor.slug, vendor.businessName)}
                          aria-label={
                            on
                              ? `${vendor.businessName} is attached`
                              : `Attach ${vendor.businessName}`
                          }
                        >
                          {on ? "Attached" : "Attach"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          <p className="text-sm text-mist">
            Attaching invites the vendor. They confirm or decline from their calendar, and you see
            it here.
          </p>
          <Link
            href="/vendors"
            className={buttonClasses({ variant: "ghost", size: "sm", className: "self-start" })}
          >
            Browse all vendors
          </Link>
        </section>
      </div>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </main>
  );
}
