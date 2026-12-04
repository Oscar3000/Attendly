"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatEventDateShort } from "@/lib/timezones";
import {
  useCreateCalendarFeedMutation,
  useDeleteCalendarFeedMutation,
  type CalendarFeedLink,
} from "@/store/vendorApi";

interface CalendarFeedCardProps {
  // When the current link was made, or null while the feed is off
  createdAt: string | null;
  timeZone: string;
}

/**
 * Subscribe in a calendar app (T-816): turn the feed on, copy its link (shown once, like a door
 * helper's), replace a lost link, or turn the feed off
 */
export function CalendarFeedCard({ createdAt: initial, timeZone }: CalendarFeedCardProps) {
  const [createdAt, setCreatedAt] = useState(initial);
  const [link, setLink] = useState<CalendarFeedLink | null>(null);
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [create, { isLoading: creating }] = useCreateCalendarFeedMutation();
  const [remove, { isLoading: removing }] = useDeleteCalendarFeedMutation();

  const newLink = async () => {
    setError(null);
    try {
      const created = await create().unwrap();
      setLink(created);
      setCreatedAt(created.createdAt);
      setCopied("idle");
    } catch {
      setError("Couldn't make a link. Try again.");
    }
  };
  const turnOff = async () => {
    setError(null);
    try {
      await remove().unwrap();
      setLink(null);
      setCreatedAt(null);
    } catch {
      setError("Couldn't turn it off. Try again.");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!.url);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <section aria-labelledby="feed-heading" className="rounded-[18px] bg-card p-5">
      <h2 id="feed-heading" className="font-semibold">
        See bookings in your calendar app
      </h2>
      <p className="mt-1 text-sm text-slate">
        Subscribe from Google, Apple or Outlook Calendar to see your confirmed and tentative
        bookings there. It updates by itself, though Google can take a few hours.
      </p>

      {link ? (
        <div className="mt-4 animate-pop rounded-2xl bg-lime p-4">
          <p className="text-[15px]">
            Copy your link now: for your privacy it won&apos;t be shown again. Anyone with it can
            see your bookings, so keep it to yourself.
          </p>
          <input
            readOnly
            value={link.url}
            onFocus={(e) => e.target.select()}
            aria-label="Calendar feed link"
            className="mt-3 h-12 w-full rounded-xl bg-card px-3.5 font-mono text-sm"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="sm" onClick={() => void copy()}>
              Copy link
            </Button>
            <a
              href={link.webcalUrl}
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              Open in my calendar app
            </a>
            <span role="status" className="text-sm font-medium">
              {copied === "copied" && "Copied"}
              {copied === "failed" && "Couldn't copy; select the link and copy it"}
            </span>
          </div>
          <p className="mt-3 text-sm">
            Google Calendar: Other calendars, +, From URL. Apple Calendar: File, New Calendar
            Subscription.
          </p>
        </div>
      ) : createdAt ? (
        <p className="mt-3 text-[15px]">
          Your link is on, made {formatEventDateShort(new Date(createdAt), timeZone)}. Lost it? Get
          a new one; the old one stops working.
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-x-4">
        <Button
          variant={createdAt ? "outline" : "secondary"}
          size="sm"
          disabled={creating || removing}
          onClick={() => void newLink()}
        >
          {createdAt ? "Get a new link" : "Get a subscribe link"}
        </Button>
        {createdAt && (
          <button
            type="button"
            disabled={creating || removing}
            onClick={() => void turnOff()}
            className="min-h-11 px-2 font-semibold underline"
          >
            Turn off
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
