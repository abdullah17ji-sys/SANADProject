import { cx } from "@/components/courses/ui";

const MIN_BOXES = 4;
const MAX_BOXES = 8;

/**
 * How many boxes to draw for a code of `length` digits. The provider sets the
 * code length (4 today, 4 to 8 accepted), so start at 4 and grow as digits come.
 */
export function codeBoxCount(length) {
  return Math.min(MAX_BOXES, Math.max(MIN_BOXES, length));
}

/**
 * The look of the code field (Figma 56:133): one box per digit. Purely visual,
 * so it is hidden from assistive tech; the real input sits on top of it, which
 * keeps typing, paste and one-time-code autofill working. Always left to right,
 * since digits read that way in Arabic too.
 */
export function CodeBoxes({ value, focused = false }) {
  const count = codeBoxCount(value.length);
  const active = Math.min(value.length, count - 1);
  return (
    <div aria-hidden="true" dir="ltr" className="flex gap-2 sm:gap-3">
      {Array.from({ length: count }, (_, i) => {
        const isActive = focused && i === active;
        return (
          <span
            key={i}
            data-box={i}
            data-active={isActive ? "true" : undefined}
            className={cx(
              "flex h-14 min-w-0 flex-1 items-center justify-center rounded-2xl border bg-paper font-display text-2xl text-ink tabular-nums sm:h-16",
              isActive ? "border-2 border-ink" : "border-border-strong",
            )}
          >
            {value[i] ?? ""}
          </span>
        );
      })}
    </div>
  );
}
