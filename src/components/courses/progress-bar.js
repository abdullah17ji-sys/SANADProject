import { cx } from "@/components/courses/ui";

/**
 * A 0–100 progress bar, same look as the instructor's Students tab
 * (warm fill on a sunken track). `label` is read by screen readers.
 */
export function ProgressBar({ percent, label, className }) {
  const value = Math.min(100, Math.max(0, Math.round(Number(percent) || 0)));
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cx(
        "h-2 overflow-hidden rounded-full bg-paper-sunken",
        className,
      )}
    >
      <div
        className="h-full rounded-full bg-warm transition-[width] duration-300"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}
