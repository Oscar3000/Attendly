import { addMonths, monthLabel, monthOf, monthWeeks } from "@/lib/vendor-bookings";
import { cn } from "@/lib/utils";

const list = (days: number[]) =>
  days.length < 2 ? days.join("") : `${days.slice(0, -1).join(", ")} and ${days.at(-1)}`;

/**
 * A vendor's taken days for the next months on their public page (T-810), when they choose to
 * show them: dates only, never what or for whom. Each month reads as one sentence to a screen
 * reader; the grid is for the eye
 */
export function AvailabilityStrip({
  takenDays,
  today,
  months,
}: {
  takenDays: string[];
  today: string;
  months: number;
}) {
  const taken = new Set(takenDays);
  const keys = Array.from({ length: months }, (_, n) => addMonths(monthOf(today), n));

  return (
    <section aria-labelledby="availability-heading" className="rounded-[24px] bg-card p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="availability-heading"
          className="font-display text-[26px] font-extrabold tracking-tight"
        >
          Availability
        </h2>
        <p className="font-mono text-[13px] text-slate">Next {months} months · taken days in ink</p>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {keys.map((month) => {
          const takenThisMonth = takenDays
            .filter((day) => monthOf(day) === month && day >= today)
            .map((day) => Number(day.slice(8)));
          return (
            <li key={month}>
              <p className="mb-1.5 text-sm font-semibold">{monthLabel(month)}</p>
              <p className="sr-only">
                {takenThisMonth.length > 0
                  ? `Taken on the ${list(takenThisMonth)}`
                  : "No days taken"}
              </p>
              <div aria-hidden className="grid grid-cols-7 gap-[3px]">
                {monthWeeks(month)
                  .flat()
                  .map((day, index) => (
                    <span
                      key={day ?? `blank-${index}`}
                      className={cn(
                        "aspect-square rounded-[4px]",
                        !day && "invisible",
                        day && (taken.has(day) ? "bg-ink" : day < today ? "bg-line" : "bg-sand"),
                      )}
                    />
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
