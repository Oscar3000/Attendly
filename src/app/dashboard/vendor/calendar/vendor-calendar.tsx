"use client";

import { useState } from "react";
import { SidePanel } from "@/components/ui/side-panel";
import { Toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import {
  UPCOMING_DAYS,
  addDays,
  addMonths,
  bookingStatusLabel,
  bookingDays,
  bookingWhen,
  bookingsByDay,
  clashingDays,
  localDate,
  monthLabel,
  monthOf,
  monthWeeks,
  type BookingStatus,
} from "@/lib/vendor-bookings";
import { formatEventDateShort, utcToZonedLocal } from "@/lib/timezones";
import { cn } from "@/lib/utils";
import {
  useDeleteVendorBookingMutation,
  useGetVendorBookingsQuery,
  useRespondToEventBookingMutation,
  useSetVendorAvailabilityMutation,
  useUpdateVendorBookingMutation,
  type BookingForm as BookingFormValues,
  type BookingSaved,
  type VendorBookingInfo,
} from "@/store/vendorApi";
import { BookingForm } from "./booking-form";
import { CalendarFeedCard } from "./calendar-feed-card";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// A booking's chip and dot colours: an Attendly event's confirmed booking stands out in ink
function chipClass(booking: VendorBookingInfo): string {
  if (booking.status === "CONFIRMED" && booking.eventId) return "border-ink bg-ink text-paper";
  switch (booking.status) {
    case "CONFIRMED":
      return "border-lime bg-lime text-ink";
    case "TENTATIVE":
      return "border-ink bg-card text-ink";
    case "INQUIRY":
      return "border-sand bg-sand text-ink";
    case "CANCELLED":
      return "border-line bg-card text-slate line-through";
  }
}

const LEGEND: { label: string; className: string }[] = [
  { label: "Confirmed", className: "bg-lime" },
  { label: "Tentative", className: "border-[1.5px] border-ink" },
  { label: "Inquiry", className: "bg-sand" },
  { label: "From an Attendly event", className: "bg-ink" },
];

// The form's values for a booking, its times back on its own clock
const formValues = (booking: VendorBookingInfo): BookingFormValues => ({
  title: booking.title,
  startsAt: utcToZonedLocal(new Date(booking.startsAt), booking.timezone),
  endsAt: utcToZonedLocal(new Date(booking.endsAt), booking.timezone),
  timezone: booking.timezone,
  venueName: booking.venueName ?? "",
  status: booking.status,
  notes: booking.notes ?? "",
});

const lastDayOf = (month: string) => addDays(`${addMonths(month, 1)}-01`, -1);

interface VendorCalendarProps {
  // Today on the vendor's clock, and their default time zone for new bookings
  today: string;
  timeZone: string;
  timeZones: string[];
  showAvailability: boolean;
  // When the calendar feed's link was made (T-816), or null while it's off
  feedCreatedAt: string | null;
}

/**
 * The vendor's calendar (T-810): a month grid, the selected booking, the next 90 days, and
 * whether the public page shows taken days. Bookings are added and edited in a side panel; two
 * on one day are flagged, never refused
 */
export function VendorCalendar({
  today,
  timeZone,
  timeZones,
  showAvailability,
  feedCreatedAt,
}: VendorCalendarProps) {
  const [month, setMonth] = useState(monthOf(today));
  const [selectedId, setSelectedId] = useState<string>();
  const [panel, setPanel] = useState<{ booking?: VendorBookingInfo; initial: BookingFormValues }>();
  const [toast, setToast] = useState<string | null>(null);
  const [availability, setAvailability] = useState(showAvailability);

  const monthQuery = useGetVendorBookingsQuery({ from: `${month}-01`, to: lastDayOf(month) });
  const upcomingQuery = useGetVendorBookingsQuery({
    from: today,
    to: addDays(today, UPCOMING_DAYS),
  });
  const [update, { isLoading: updating }] = useUpdateVendorBookingMutation();
  const [respondTo, { isLoading: responding }] = useRespondToEventBookingMutation();
  const [remove, { isLoading: removing }] = useDeleteVendorBookingMutation();
  const [saveAvailability, { isLoading: savingAvailability }] = useSetVendorAvailabilityMutation();

  const monthBookings = monthQuery.data?.bookings ?? [];
  const byDay = bookingsByDay(monthBookings);
  const clashes = clashingDays(monthBookings).filter((day) => monthOf(day) === month);
  const upcoming = (upcomingQuery.data?.bookings ?? []).filter(
    // Still running or ahead, by day: today comes from the server, so rendering stays pure
    (booking) =>
      booking.status !== "CANCELLED" &&
      bookingDays(new Date(booking.startsAt), new Date(booking.endsAt), booking.timezone).at(-1)! >=
        today,
  );
  const selected =
    monthBookings.find(({ id }) => id === selectedId) ??
    upcoming.find(({ id }) => id === selectedId);

  const openNew = (date = today) =>
    setPanel({
      initial: {
        title: "",
        startsAt: `${date}T10:00`,
        endsAt: `${date}T16:00`,
        timezone: timeZone,
        venueName: "",
        status: "CONFIRMED",
        notes: "",
      },
    });

  const afterSave = ({ booking, sameDay }: BookingSaved, verb: string) => {
    setSelectedId(booking.id);
    setMonth(monthOf(localDate(new Date(booking.startsAt), booking.timezone)));
    setToast(
      sameDay.length > 0
        ? `${verb}. Also booked that day: ${sameDay.map(({ title }) => title).join(", ")}. Check you can be in both places.`
        : `${verb}.`,
    );
  };

  // An event booking's answer goes through the host's event, so both sides change (T-812)
  const respond = async (booking: VendorBookingInfo, accept: boolean) => {
    if (!accept && !window.confirm(`Decline "${booking.title}"? The host will be told.`)) return;
    try {
      await respondTo({ id: booking.id, accept }).unwrap();
      setToast(accept ? "Accepted. The host has been told." : "Declined. The host has been told.");
    } catch {
      setToast("Couldn't send your answer. Please try again.");
    }
  };

  const setStatus = async (booking: VendorBookingInfo, status: BookingStatus) => {
    try {
      afterSave(
        await update({ id: booking.id, ...formValues(booking), status }).unwrap(),
        `Marked ${bookingStatusLabel(status).toLowerCase()}`,
      );
    } catch {
      setToast("Couldn't change the booking. Please try again.");
    }
  };

  const handleDelete = async (booking: VendorBookingInfo) => {
    if (!window.confirm(`Delete "${booking.title}" from your calendar? This can't be undone.`))
      return;
    try {
      await remove(booking.id).unwrap();
      setSelectedId(undefined);
      setToast("Booking deleted.");
    } catch {
      setToast("Couldn't delete the booking. Please try again.");
    }
  };

  const toggleAvailability = async (show: boolean) => {
    setAvailability(show);
    try {
      await saveAvailability(show).unwrap();
    } catch {
      setAvailability(!show);
      setToast("Couldn't change that. Please try again.");
    }
  };

  return (
    <>
      <div className="mt-6 flex justify-end">
        <Button type="button" onClick={() => openNew()}>
          Add booking
        </Button>
      </div>

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="month-heading" className="rounded-[24px] bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={`Previous month, ${monthLabel(addMonths(month, -1))}`}
                onClick={() => setMonth(addMonths(month, -1))}
                className="grid size-11 place-items-center rounded-full border-[1.5px] border-line"
              >
                <span aria-hidden>←</span>
              </button>
              <h2
                id="month-heading"
                aria-live="polite"
                className="min-w-[180px] text-center font-display text-[26px] font-extrabold tracking-tight"
              >
                {monthLabel(month)}
              </h2>
              <button
                type="button"
                aria-label={`Next month, ${monthLabel(addMonths(month, 1))}`}
                onClick={() => setMonth(addMonths(month, 1))}
                className="grid size-11 place-items-center rounded-full border-[1.5px] border-line"
              >
                <span aria-hidden>→</span>
              </button>
            </div>
            <ul className="flex flex-wrap gap-3 text-[13px] text-slate" aria-label="Key">
              {LEGEND.map(({ label, className }) => (
                <li key={label} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={cn("size-3 rounded-[3px]", className)} />
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <table className="mt-5 w-full table-fixed border-separate border-spacing-1">
            <thead>
              <tr>
                {WEEKDAYS.map((day) => (
                  <th key={day} scope="col" className="font-mono text-xs font-normal text-slate">
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthWeeks(month).map((week) => (
                // Every week has at least one date of the month
                <tr key={week.find(Boolean)!}>
                  {week.map((date, index) =>
                    date ? (
                      <td
                        key={date}
                        className={cn(
                          "h-24 rounded-xl border-[1.5px] p-1.5 align-top",
                          date === today ? "border-ink bg-paper" : "border-line",
                          clashes.includes(date) && "border-ember",
                        )}
                      >
                        <span
                          className={cn(
                            "block font-mono text-xs",
                            date === today ? "font-medium text-ink" : "text-slate",
                          )}
                        >
                          {Number(date.slice(8))}
                          {date === today && <span className="sr-only"> (today)</span>}
                        </span>
                        <ul className="mt-1 grid gap-1">
                          {(byDay.get(date) ?? []).map((booking) => (
                            <li key={booking.id}>
                              <button
                                type="button"
                                onClick={() => setSelectedId(booking.id)}
                                aria-pressed={booking.id === selectedId}
                                className={cn(
                                  "block min-h-7 w-full truncate rounded-lg border-[1.5px] px-1.5 text-left text-xs font-semibold",
                                  chipClass(booking),
                                  booking.id === selectedId &&
                                    "outline-2 outline-offset-1 outline-ink",
                                )}
                              >
                                <span className="sr-only">
                                  {bookingStatusLabel(booking.status)}:{" "}
                                </span>
                                {booking.title}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </td>
                    ) : (
                      <td key={`blank-${index}`} aria-hidden />
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {monthQuery.isError && (
            <p role="alert" className="mt-3 text-danger">
              Couldn&apos;t load this month. Reload the page to try again.
            </p>
          )}
          {clashes.length > 0 && (
            <p
              role="status"
              className="mt-4 rounded-[14px] border-[1.5px] border-ember p-3.5 text-sm"
            >
              <span className="font-semibold">
                Two or more bookings on{" "}
                {clashes
                  .map((day) => formatEventDateShort(new Date(`${day}T12:00:00Z`), "UTC"))
                  .join(", ")}
                .
              </span>{" "}
              Allowed, but check you can be in both places.
            </p>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section
            aria-labelledby="booking-heading"
            className="rounded-[24px] bg-ink p-6 text-paper"
          >
            {selected ? (
              <>
                <p className="font-mono text-[13px] text-mist">{bookingWhen(selected)}</p>
                <h2
                  id="booking-heading"
                  className="mt-1.5 font-display text-[26px] leading-[1.05] font-extrabold tracking-tight break-words"
                >
                  {selected.title}
                </h2>
                {selected.venueName && <p className="mt-2 text-mist">{selected.venueName}</p>}
                <p className="mt-3">
                  <span className="rounded-full bg-graphite px-3 py-1 text-sm font-semibold">
                    {bookingStatusLabel(selected.status)}
                  </span>
                  {selected.eventId && (
                    <span className="ml-2 text-sm text-mist">From an Attendly event</span>
                  )}
                </p>
                {selected.eventLink && (
                  <div className="mt-4 rounded-[14px] bg-graphite p-3.5 text-[15px]">
                    <p className="font-mono text-xs text-mist">
                      Attendly event
                      {selected.eventLink.headcount !== null &&
                        ` · ${selected.eventLink.headcount} confirmed ${selected.eventLink.headcount === 1 ? "guest" : "guests"}`}
                    </p>
                    <p className="mt-1.5 text-mist">
                      {selected.eventLink.status === "INVITED"
                        ? `The host added you${selected.eventLink.role ? ` as "${selected.eventLink.role}"` : ""}. Accept or decline: they'll be told.`
                        : selected.eventLink.status === "ACCEPTED"
                          ? `You accepted${selected.eventLink.role ? ` as "${selected.eventLink.role}"` : ""}. You see the date, venue and headcount, never the guest list.`
                          : "You declined this event."}
                    </p>
                  </div>
                )}
                {selected.notes && (
                  <p className="mt-4 rounded-[14px] bg-graphite p-3.5 text-[15px] whitespace-pre-line">
                    {selected.notes}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  {selected.eventLink ? (
                    <>
                      {selected.eventLink.status !== "ACCEPTED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="light"
                          loading={responding}
                          onClick={() => void respond(selected, true)}
                        >
                          Accept
                        </Button>
                      )}
                      {selected.eventLink.status !== "DECLINED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={responding}
                          onClick={() => void respond(selected, false)}
                        >
                          Decline
                        </Button>
                      )}
                    </>
                  ) : (
                    (selected.status === "INQUIRY" || selected.status === "TENTATIVE") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="light"
                        loading={updating}
                        onClick={() => void setStatus(selected, "CONFIRMED")}
                      >
                        Confirm
                      </Button>
                    )
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPanel({ booking: selected, initial: formValues(selected) })}
                  >
                    Edit
                  </Button>
                  {selected.eventLink ? null : selected.status !== "CANCELLED" ? (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void setStatus(selected, "CANCELLED")}
                      className="min-h-11 px-2 font-semibold text-mist underline"
                    >
                      Cancel booking
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={removing}
                      onClick={() => void handleDelete(selected)}
                      className="min-h-11 px-2 font-semibold text-mist underline"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 id="booking-heading" className="sr-only">
                  Booking
                </h2>
                <p className="text-mist">Pick a booking to see its details, or add one.</p>
              </>
            )}
          </section>

          <section aria-labelledby="upcoming-heading" className="rounded-[24px] bg-card p-6">
            <h2
              id="upcoming-heading"
              className="font-display text-[22px] font-extrabold tracking-tight"
            >
              Next {UPCOMING_DAYS} days
            </h2>
            {upcoming.length === 0 ? (
              <p className="mt-2 text-slate">
                {upcomingQuery.isLoading ? "Loading…" : "Nothing booked yet."}
              </p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {upcoming.map((booking) => (
                  <li key={booking.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(booking.id);
                        setMonth(monthOf(localDate(new Date(booking.startsAt), booking.timezone)));
                      }}
                      aria-pressed={booking.id === selectedId}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-3 rounded-[14px] border-[1.5px] px-3 py-2 text-left",
                        booking.id === selectedId ? "border-ink bg-paper" : "border-line",
                      )}
                    >
                      <span className="min-w-14 font-mono text-[13px] text-slate">
                        {formatEventDateShort(new Date(booking.startsAt), booking.timezone).replace(
                          /, \d{4}$/,
                          "",
                        )}
                      </span>
                      <span className="flex-1 truncate font-semibold">{booking.title}</span>
                      <span
                        aria-hidden
                        className={cn(
                          "size-2.5 shrink-0 rounded-[3px] border-[1.5px]",
                          chipClass(booking),
                        )}
                      />
                      <span className="sr-only">{bookingStatusLabel(booking.status)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[18px] bg-card p-5">
            <span>
              <span className="block font-semibold">Show my availability publicly</span>
              <span className="block text-sm text-slate">
                Taken days for the next six months on your page. No names, no clients.
              </span>
            </span>
            <input
              type="checkbox"
              checked={availability}
              disabled={savingAvailability}
              onChange={(e) => void toggleAvailability(e.target.checked)}
              className="size-5.5 shrink-0 accent-ink"
            />
          </label>

          <CalendarFeedCard createdAt={feedCreatedAt} timeZone={timeZone} />
        </div>
      </div>

      <SidePanel
        open={panel !== undefined}
        onClose={() => setPanel(undefined)}
        label={panel?.booking ? "Edit booking" : "Add a booking"}
      >
        {panel && (
          <BookingForm
            id={panel.booking?.id}
            initial={panel.initial}
            timeZones={timeZones}
            onSaved={(saved) => {
              setPanel(undefined);
              afterSave(saved, panel.booking ? "Booking saved" : "Booking added");
            }}
          />
        )}
      </SidePanel>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
