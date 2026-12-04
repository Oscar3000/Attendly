/**
 * One platform number on the console Overview (T-706): the last 30 days in large type, the
 * change against the 30 days before, and a pair of thin CSS bars comparing the two. Each bar
 * is labelled with its period and value in text, so nothing is read from colour alone
 */

interface MetricTileProps {
  label: string;
  // What is counted, in a few words
  detail: string;
  current: number;
  previous: number;
  // How a value reads, e.g. money; a plain number by default
  format?: (value: number) => string;
}

const numberFormat = new Intl.NumberFormat("en-GB");

// "+25%", "−10%", "No change", or "New" when there was nothing before
export function changeLabel(current: number, previous: number): string {
  if (current === previous) return "No change";
  if (previous === 0) return "New";
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return current > previous ? "Up <1%" : "Down <1%";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

export function MetricTile({
  label,
  detail,
  current,
  previous,
  format = (value) => numberFormat.format(value),
}: MetricTileProps) {
  const max = Math.max(current, previous, 1);
  const bars = [
    { period: "Last 30 days", value: current, className: "bg-ink" },
    { period: "30 days before", value: previous, className: "bg-mist" },
  ];

  return (
    <li className="rounded-2xl border-[1.5px] border-line bg-card p-5">
      <h3 className="text-[15px] font-semibold">{label}</h3>
      <p className="text-sm text-slate">{detail}</p>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="font-display text-4xl leading-none font-extrabold tracking-tight">
          {format(current)}
        </span>
        <span className="font-mono text-[13px] text-slate">
          {changeLabel(current, previous)}
          <span className="sr-only"> against the 30 days before</span>
        </span>
      </p>
      <dl className="mt-4 grid gap-1.5">
        {bars.map((bar) => (
          <div key={bar.period}>
            <div className="flex justify-between font-mono text-xs text-slate">
              <dt>{bar.period}</dt>
              <dd className="text-ink">{format(bar.value)}</dd>
            </div>
            <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-sand">
              {bar.value > 0 && (
                <div
                  className={`h-2 rounded-full ${bar.className}`}
                  style={{ width: `${Math.max((bar.value / max) * 100, 2)}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </dl>
    </li>
  );
}
