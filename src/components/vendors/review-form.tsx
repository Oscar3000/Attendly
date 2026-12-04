"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { REVIEW_TEXT_MAX } from "@/lib/vendor-reviews";
import { fieldErrorsFrom, selectClass } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { useWriteVendorReviewMutation } from "@/store/vendorApi";

type Field = "rating" | "text" | "eventVendorId" | "eventDate" | "eventType";

export interface ReviewFormEvent {
  eventVendorId: string;
  // "Ada & Charles · Saturday, May 22, 2027"
  label: string;
}

interface ReviewFormProps {
  slug: string;
  businessName: string;
  // The author's past Attendly events this vendor worked, not reviewed yet
  events: ReviewFormEvent[];
  // Whether a review of a hire outside Attendly is still open to them
  outside: boolean;
  // Today, the latest date an outside event can have
  today: string;
  eventTypes: { value: string; label: string }[];
  // The event to start on (from the host's event dashboard); the first otherwise
  picked?: string | undefined;
}

const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

/**
 * Write a review (T-817) on a vendor's page. With Attendly events the vendor worked, the
 * first is picked and the review is a verified booking; "Outside Attendly" asks when and what
 * kind of event it was instead
 */
export function ReviewForm({
  slug,
  businessName,
  events,
  outside,
  today,
  eventTypes,
  picked,
}: ReviewFormProps) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [eventVendorId, setEventVendorId] = useState(
    events.find((event) => event.eventVendorId === picked)?.eventVendorId ??
      events[0]?.eventVendorId ??
      "",
  );
  const [eventDate, setEventDate] = useState("");
  const [eventType, setEventType] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [write, { isLoading }] = useWriteVendorReviewMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(undefined);
    try {
      await write({
        slug,
        review: { rating, text, eventVendorId, eventDate, eventType },
      }).unwrap();
      setSent(true);
      router.refresh();
    } catch (error) {
      const status = (error as { status?: number }).status;
      const message = (error as { data?: { error?: string } }).data?.error;
      const fieldErrors = fieldErrorsFrom<Field>(error);
      if (fieldErrors) setErrors(fieldErrors);
      else if (status === 429) setFormError("You've written several reviews today. Try tomorrow.");
      else if (status === 409 || status === 403) setFormError(message);
      else setFormError("Couldn't save your review. Please try again.");
    }
  };

  if (sent) {
    return (
      <p role="status" className="rounded-[18px] bg-lime p-5 font-semibold text-ink">
        Thanks for reviewing {businessName}.
      </p>
    );
  }

  const describedBy = (field: Field) => (errors[field] ? `review-${field}-error` : undefined);
  const errorText = (field: Field) =>
    errors[field] && (
      <p id={`review-${field}-error`} className="mt-1 text-sm text-danger">
        {errors[field]}
      </p>
    );

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className="flex flex-col gap-4 rounded-[22px] bg-card p-6"
    >
      <h3 className="font-display text-xl font-extrabold tracking-tight">Write a review</h3>

      {events.length > 0 && (
        <div>
          <label htmlFor="review-event" className="mb-1.5 block text-[15px] font-semibold">
            Which event?
          </label>
          <select
            id="review-event"
            value={eventVendorId}
            onChange={(e) => setEventVendorId(e.target.value)}
            aria-invalid={errors.eventVendorId ? true : undefined}
            aria-describedby={describedBy("eventVendorId")}
            className={selectClass}
          >
            {events.map((event) => (
              <option key={event.eventVendorId} value={event.eventVendorId}>
                {event.label}
              </option>
            ))}
            {outside && <option value="">Outside Attendly</option>}
          </select>
          {errorText("eventVendorId")}
          {eventVendorId && (
            <p className="mt-1 text-sm text-slate">
              Shown as a verified booking: they worked your event through Attendly.
            </p>
          )}
        </div>
      )}

      <fieldset aria-describedby={describedBy("rating")}>
        <legend className="mb-1.5 text-[15px] font-semibold">Your rating</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-line px-3.5 has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === value}
                onChange={() => setRating(value)}
                className="sr-only"
              />
              <span aria-hidden>{"★".repeat(value)}</span>
              <span className="text-sm">{RATING_WORDS[value]}</span>
            </label>
          ))}
        </div>
        {errorText("rating")}
      </fieldset>

      {!eventVendorId && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="review-date" className="mb-1.5 block text-[15px] font-semibold">
              When was your event?
            </label>
            <input
              id="review-date"
              type="date"
              max={today}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              aria-invalid={errors.eventDate ? true : undefined}
              aria-describedby={describedBy("eventDate")}
              className="h-12 w-full rounded-[14px] border-[1.5px] border-line bg-card px-4"
            />
            {errorText("eventDate")}
          </div>
          <div>
            <label htmlFor="review-type" className="mb-1.5 block text-[15px] font-semibold">
              What kind of event?
            </label>
            <select
              id="review-type"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              aria-invalid={errors.eventType ? true : undefined}
              aria-describedby={describedBy("eventType")}
              className={selectClass}
            >
              <option value="">Choose</option>
              {eventTypes.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {errorText("eventType")}
          </div>
        </div>
      )}

      <div>
        <label htmlFor="review-text" className="mb-1.5 block text-[15px] font-semibold">
          How did it go?
        </label>
        <textarea
          id="review-text"
          rows={4}
          maxLength={REVIEW_TEXT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={errors.text ? true : undefined}
          aria-describedby={describedBy("text")}
          className="w-full resize-y rounded-[14px] border-[1.5px] border-line bg-card px-4 py-3"
        />
        {errorText("text")}
        <p className="mt-1 text-sm text-slate">
          Shown with your first name and last initial. {businessName} can reply.
        </p>
      </div>

      {formError && (
        <p role="alert" className="text-danger">
          {formError}
        </p>
      )}
      <div>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Posting…" : "Post review"}
        </Button>
      </div>
    </form>
  );
}
