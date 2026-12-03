"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  GUESTS_MAX,
  HONEYPOT_FIELD,
  MESSAGE_MAX,
  NAME_MAX,
  VENUE_MAX,
  type InquiryEventOption,
} from "@/lib/vendor-inquiries";
import { fieldErrorsFrom } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { useSendVendorInquiryMutation, type InquiryForm as InquiryValues } from "@/store/vendorApi";

type Field = keyof InquiryValues;

const inputClass =
  "w-full rounded-[14px] border-0 bg-graphite px-4 text-paper placeholder:text-mist/70 aria-invalid:outline-2 aria-invalid:outline-ember";
const labelClass = "flex flex-col gap-1.5 text-[15px] font-semibold";

function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  return message ? (
    <span id={id} className="text-sm font-normal text-ember">
      {message}
    </span>
  ) : null;
}

/**
 * "Ask about your date" on a vendor's page (T-811): Attendly passes the message on by email and
 * the vendor replies to the sender directly. A signed-in host can pick one of their events to
 * fill in its date, venue and expected guests, never its guest list
 */
export function InquiryForm({
  slug,
  businessName,
  events,
  sender,
}: {
  slug: string;
  businessName: string;
  events: InquiryEventOption[];
  // The signed-in account, to fill in who's asking
  sender: { name: string; email: string } | null;
}) {
  const empty: InquiryValues = {
    name: sender?.name ?? "",
    email: sender?.email ?? "",
    phone: "",
    eventDate: "",
    venue: "",
    guests: "",
    message: "",
    eventId: "",
    [HONEYPOT_FIELD]: "",
  };
  const [form, setForm] = useState<InquiryValues>(empty);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [send, { isLoading }] = useSendVendorInquiryMutation();

  const set = (changes: Partial<InquiryValues>) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const field of Object.keys(changes)) delete next[field as Field];
      return next;
    });
  };

  const pickEvent = (eventId: string) => {
    const event = events.find(({ id }) => id === eventId);
    set(
      event
        ? {
            eventId,
            eventDate: event.date,
            venue: event.venue ?? "",
            guests: event.guests ? String(event.guests) : "",
          }
        : { eventId: "" },
    );
  };

  const field = (name: Field) => ({
    id: `inquiry-${name}`,
    name,
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set({ [name]: e.target.value }),
    disabled: isLoading,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `inquiry-${name}-error` : undefined,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(undefined);
    try {
      await send({ slug, inquiry: form }).unwrap();
      setSent(true);
    } catch (error) {
      const status = (error as { status?: number }).status;
      const fieldErrors = fieldErrorsFrom<Field>(error);
      if (fieldErrors) setErrors(fieldErrors);
      else if (status === 429)
        setFormError("You've sent a lot of messages. Please try again later.");
      else setFormError("Couldn't send your message. Please try again.");
    }
  };

  if (sent) {
    return (
      <div role="status" className="mt-5 flex flex-col gap-2.5">
        <span
          aria-hidden
          className="grid size-12 place-items-center rounded-full bg-lime text-xl text-ink"
        >
          ✓
        </span>
        <h3 className="font-display text-[26px] font-extrabold tracking-tight">
          Sent to {businessName}
        </h3>
        <p className="text-mist">
          We emailed you a receipt. {businessName} replies to {form.email} directly
          {form.phone ? ", or on WhatsApp" : ""}.
        </p>
        <button
          type="button"
          onClick={() => {
            setForm(empty);
            setSent(false);
          }}
          className="min-h-11 self-start font-semibold underline"
        >
          Send another
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 flex flex-col gap-3.5">
      <h3 className="font-semibold">Ask about your date</h3>
      {events.length > 0 && (
        <label className={labelClass}>
          Your event
          <select
            id="inquiry-eventId"
            value={form.eventId}
            onChange={(e) => pickEvent(e.target.value)}
            disabled={isLoading}
            aria-describedby="inquiry-eventId-hint"
            className={cn(inputClass, "h-13")}
          >
            <option value="">Not on Attendly</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title} · {event.date}
              </option>
            ))}
          </select>
          <span id="inquiry-eventId-hint" className="text-sm font-normal text-mist">
            Shares its date, venue and about how many guests. Never your guest list.
          </span>
          <FieldError id="inquiry-eventId-error" message={errors.eventId} />
        </label>
      )}
      <label className={labelClass}>
        Your name
        <input
          {...field("name")}
          autoComplete="name"
          maxLength={NAME_MAX}
          className={cn(inputClass, "h-13")}
        />
        <FieldError id="inquiry-name-error" message={errors.name} />
      </label>
      <label className={labelClass}>
        Email
        <input
          {...field("email")}
          type="email"
          autoComplete="email"
          className={cn(inputClass, "h-13")}
        />
        <FieldError id="inquiry-email-error" message={errors.email} />
      </label>
      <label className={labelClass}>
        <span>
          WhatsApp number <span className="font-normal text-mist">(optional, but faster)</span>
        </span>
        <input
          {...field("phone")}
          type="tel"
          autoComplete="tel"
          placeholder="0801 234 5678"
          className={cn(inputClass, "h-13")}
        />
        <FieldError id="inquiry-phone-error" message={errors.phone} />
      </label>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <label className={labelClass}>
          Event date
          <input {...field("eventDate")} type="date" className={cn(inputClass, "h-13")} />
          <FieldError id="inquiry-eventDate-error" message={errors.eventDate} />
        </label>
        <label className={labelClass}>
          Guests (about)
          <input
            {...field("guests")}
            type="number"
            inputMode="numeric"
            min={1}
            max={GUESTS_MAX}
            className={cn(inputClass, "h-13")}
          />
          <FieldError id="inquiry-guests-error" message={errors.guests} />
        </label>
      </div>
      <label className={labelClass}>
        Venue <span className="sr-only">(optional)</span>
        <input {...field("venue")} maxLength={VENUE_MAX} className={cn(inputClass, "h-13")} />
        <FieldError id="inquiry-venue-error" message={errors.venue} />
      </label>
      <label className={labelClass}>
        Message
        <textarea
          {...field("message")}
          rows={4}
          maxLength={MESSAGE_MAX}
          placeholder={`Hi, are you free on our date? Here's what we need…`}
          className={cn(inputClass, "resize-y py-3")}
        />
        <FieldError id="inquiry-message-error" message={errors.message} />
      </label>
      {/* For bots only: hidden from people and screen readers, never focused */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input
            name={HONEYPOT_FIELD}
            tabIndex={-1}
            autoComplete="off"
            value={form[HONEYPOT_FIELD]}
            onChange={(e) => set({ [HONEYPOT_FIELD]: e.target.value })}
          />
        </label>
      </div>
      {formError && (
        <p role="alert" className="text-sm font-semibold text-ember">
          {formError}
        </p>
      )}
      <Button type="submit" loading={isLoading}>
        Send message
      </Button>
      <p className="text-sm text-mist">
        Attendly passes your message on; {businessName} replies to you directly. Their email address
        stays private.
      </p>
    </form>
  );
}
