"use client";

import { useState } from "react";
import { FormError } from "@/components/auth/auth-card";
import { fieldErrorsFrom, selectClass } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { BOOKING_STATUSES, NOTES_MAX, TITLE_MAX, VENUE_MAX } from "@/lib/vendor-bookings";
import { cn } from "@/lib/utils";
import {
  useCreateVendorBookingMutation,
  useUpdateVendorBookingMutation,
  type BookingForm as BookingFormValues,
  type BookingSaved,
} from "@/store/vendorApi";

type Field = keyof BookingFormValues;

const labelClass = "mb-1.5 block text-[15px] font-semibold text-ink";

/**
 * Add or edit a booking (T-810), in the calendar's side panel. Times are typed on the booking's
 * own clock, like an event's
 */
export function BookingForm({
  id,
  initial,
  timeZones,
  onSaved,
}: {
  // Editing this booking; a new one without
  id?: string | undefined;
  initial: BookingFormValues;
  timeZones: string[];
  onSaved: (saved: BookingSaved) => void;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [create, { isLoading: creating }] = useCreateVendorBookingMutation();
  const [update, { isLoading: updating }] = useUpdateVendorBookingMutation();
  const busy = creating || updating;

  const set = <F extends Field>(field: F, value: BookingFormValues[F]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };
  const text = (field: "title" | "startsAt" | "endsAt" | "venueName") => ({
    id: `booking-${field}`,
    value: form[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(field, e.target.value),
    disabled: busy,
    error: errors[field],
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(undefined);
    try {
      onSaved(await (id ? update({ id, ...form }) : create(form)).unwrap());
    } catch (error) {
      const fieldErrors = fieldErrorsFrom<Field>(error);
      if (fieldErrors) setErrors(fieldErrors);
      else setFormError("Couldn't save the booking. Please try again.");
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col">
      <h2 className="mb-4 font-display text-3xl font-extrabold tracking-tight">
        {id ? "Edit booking" : "Add a booking"}
      </h2>
      <TextField
        label="What is it?"
        placeholder="e.g. Ngozi & Dapo, white wedding"
        maxLength={TITLE_MAX}
        {...text("title")}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <TextField label="Starts" type="datetime-local" {...text("startsAt")} />
        <TextField label="Ends" type="datetime-local" {...text("endsAt")} />
      </div>
      <div className="mb-4">
        <label htmlFor="booking-timezone" className={labelClass}>
          Time zone
        </label>
        <select
          id="booking-timezone"
          value={form.timezone}
          onChange={(e) => set("timezone", e.target.value)}
          disabled={busy}
          className={selectClass}
        >
          {timeZones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>
      <TextField label="Venue (optional)" maxLength={VENUE_MAX} {...text("venueName")} />

      <fieldset className="mb-4">
        <legend className={labelClass}>Status</legend>
        <div className="grid grid-cols-2 gap-2">
          {BOOKING_STATUSES.map(({ value, label, hint }) => (
            <label
              key={value}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col justify-center rounded-[14px] border-2 px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-ink",
                form.status === value ? "border-ink bg-ink text-paper" : "border-line bg-card",
              )}
            >
              <input
                type="radio"
                name="status"
                checked={form.status === value}
                onChange={() => set("status", value)}
                disabled={busy}
                className="sr-only"
              />
              <span className="font-semibold">{label}</span>
              <span className={cn("text-sm", form.status === value ? "text-mist" : "text-slate")}>
                {hint}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mb-4">
        <label htmlFor="booking-notes" className={labelClass}>
          Private notes <span className="font-normal text-slate">(only you see these)</span>
        </label>
        <textarea
          id="booking-notes"
          rows={3}
          maxLength={NOTES_MAX}
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          disabled={busy}
          className="w-full resize-y rounded-[14px] border-[1.5px] border-line bg-card px-4 py-3 text-base text-ink"
        />
      </div>

      <FormError message={formError} />
      <Button type="submit" loading={busy}>
        {id ? "Save booking" : "Add booking"}
      </Button>
    </form>
  );
}
