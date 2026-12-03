"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { InquiryStatus } from "@/lib/vendor-inquiries";
import { useAddInquiryToCalendarMutation, useSetInquiryStatusMutation } from "@/store/vendorApi";

/**
 * An inquiry's controls (T-811): move it between new, replied and archived, and add it to the
 * calendar once (an INQUIRY booking on its date). The page reloads its list after each
 */
export function InquiryActions({
  id,
  status,
  hasDate,
  inCalendar,
}: {
  id: string;
  status: InquiryStatus;
  hasDate: boolean;
  inCalendar: boolean;
}) {
  const router = useRouter();
  const [setStatus, { isLoading: moving }] = useSetInquiryStatusMutation();
  const [addToCalendar, { isLoading: adding }] = useAddInquiryToCalendarMutation();
  const [error, setError] = useState<string>();

  const move = async (next: InquiryStatus) => {
    setError(undefined);
    try {
      await setStatus({ id, status: next }).unwrap();
      router.refresh();
    } catch {
      setError("Couldn't update the inquiry. Please try again.");
    }
  };

  const add = async () => {
    setError(undefined);
    try {
      await addToCalendar(id).unwrap();
      router.refresh();
    } catch {
      setError("Couldn't add it to your calendar. Please try again.");
    }
  };

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {status === "NEW" && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={moving}
          onClick={() => void move("REPLIED")}
        >
          Mark replied
        </Button>
      )}
      {status !== "ARCHIVED" ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={moving}
          onClick={() => void move("ARCHIVED")}
        >
          Archive
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={moving}
          onClick={() => void move("NEW")}
        >
          Move back to new
        </Button>
      )}
      {inCalendar ? (
        <Link
          href="/dashboard/vendor/calendar"
          className="inline-flex min-h-11 items-center px-2 font-semibold underline"
        >
          In your calendar
        </Link>
      ) : hasDate ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={adding}
          onClick={() => void add()}
        >
          Add to calendar
        </Button>
      ) : (
        <span className="px-2 text-sm text-slate">
          No date given, so nothing to add to the calendar
        </span>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
