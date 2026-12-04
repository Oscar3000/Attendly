"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormError } from "@/components/auth/auth-card";
import { selectClass } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  ORDER_MONTHS_MAX,
  describeMonths,
  formatMoney,
  orderMonths,
} from "@/lib/placement-pricing";
import { monthLabel } from "@/lib/placement-months";
import type { VendorCategory } from "@/lib/vendor-categories";
import {
  useCancelPlacementOrderMutation,
  useCreatePlacementOrderMutation,
} from "@/store/vendorApi";

const labelClass = "mb-1.5 block text-[15px] font-semibold text-ink";

export interface OrderCategory {
  value: VendorCategory;
  label: string;
  // Vendors in that homepage tab now
  vendorsNow: number;
  // Months the vendor already has there, "YYYY-MM"
  covered: string[];
}

/**
 * Order placement months (T-814a): a category, how many months, and whether to start now or on
 * the 1st of next month. The months shown are a preview: they're worked out again when the
 * payment is confirmed, so a month that passed meanwhile isn't sold
 */
export function OrderForm({
  categories,
  monthlyPrice,
  currency,
  now,
}: {
  categories: OrderCategory[];
  monthlyPrice: number;
  currency: string;
  // An ISO instant from the server, so the preview matches its clock
  now: string;
}) {
  const router = useRouter();
  const [create, { isLoading }] = useCreatePlacementOrderMutation();
  const [category, setCategory] = useState(categories[0]!.value);
  const [months, setMonths] = useState(1);
  const [start, setStart] = useState<"now" | "next">("now");
  const [error, setError] = useState<string>();

  const chosen = categories.find(({ value }) => value === category) ?? categories[0]!;
  const nowDate = new Date(now);
  const preview = orderMonths(nowDate, months, start === "next", chosen.covered);
  const startsThisMonth = preview[0] === orderMonths(nowDate, 1, false, [])[0];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await create({ category, months, startNextMonth: start === "next" }).unwrap();
      router.refresh();
    } catch (caught) {
      const { status, data } = caught as { status?: number; data?: { error?: string } };
      setError(
        (status === 409 || status === 403) && data?.error
          ? data.error
          : "Couldn't place your order. Please try again.",
      );
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="rounded-[22px] bg-card p-6" noValidate>
      <h2 className="font-display text-2xl font-extrabold tracking-tight">Buy a placement</h2>

      <fieldset className="mt-4">
        <legend className={labelClass}>Category</legend>
        <div className="grid gap-2">
          {categories.map((option) => (
            <label
              key={option.value}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-line px-3.5 py-2 has-checked:border-ink"
            >
              <input
                type="radio"
                name="category"
                value={option.value}
                checked={category === option.value}
                onChange={() => setCategory(option.value)}
                className="size-4 accent-ink"
              />
              <span className="font-semibold">{option.label}</span>
              <span className="ml-auto text-sm text-slate">
                {option.vendorsNow === 0
                  ? "Nobody in this tab now"
                  : option.vendorsNow === 1
                    ? "1 vendor in this tab now"
                    : `${option.vendorsNow} vendors in this tab now`}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="order-months" className={labelClass}>
            Months
          </label>
          <select
            id="order-months"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className={selectClass}
          >
            {Array.from({ length: ORDER_MONTHS_MAX }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 month" : `${n} months`} · {formatMoney(n * monthlyPrice, currency)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className={labelClass}>Start</span>
          <SegmentedControl
            label="Start"
            options={[
              { value: "now", label: "This month" },
              { value: "next", label: "Next month" },
            ]}
            value={start}
            onChange={setStart}
            className="w-full"
          />
        </div>
      </div>

      <div className="mt-5 rounded-xl bg-sand p-4" aria-live="polite">
        <p>
          <span className="font-semibold">{describeMonths(preview)}</span> in {chosen.label}, for{" "}
          <span className="font-semibold">{formatMoney(months * monthlyPrice, currency)}</span>.
        </p>
        <p className="mt-1 text-sm text-slate">
          {startsThisMonth
            ? `${monthLabel(preview[0]!)} runs from when we confirm your payment to the end of the month, at the full monthly price.`
            : "Each month runs from the 1st to the end of the month."}{" "}
          {chosen.covered.length > 0 &&
            "Months you already have in this category are skipped, so a renewal follows on."}
        </p>
      </div>

      <div className="mt-4">
        <FormError message={error} />
      </div>

      <div className="mt-1">
        <Button type="submit" loading={isLoading}>
          Get payment details
        </Button>
      </div>
    </form>
  );
}

// Cancel the order waiting for payment
export function CancelOrderButton({ id }: { id: string }) {
  const router = useRouter();
  const [cancel, { isLoading }] = useCancelPlacementOrderMutation();
  const [error, setError] = useState<string>();

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        loading={isLoading}
        onClick={async () => {
          if (!window.confirm("Cancel this order? Don't cancel if you've already paid.")) return;
          setError(undefined);
          try {
            await cancel(id).unwrap();
            router.refresh();
          } catch {
            setError("Couldn't cancel the order. Please try again.");
          }
        }}
      >
        Cancel order
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}
