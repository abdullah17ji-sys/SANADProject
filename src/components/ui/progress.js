import { cx } from "@/components/courses/ui";
import { clampPercent, segmentStates } from "@/lib/design/progress";

// Track and fill per surface. On light the fill is primary (#12543e, and a light
// green in dark mode), so it keeps 3:1 against the track in both themes; gold on
// the light track is only 2.2:1. On green the track is the deep green and the gold
// fill is above 3:1 on it (M3). Forced-colours mode drops backgrounds, so the
// fill turns CanvasText and the track gets a border.
const LOOKS = {
  light: {
    track: "bg-paper-sunken",
    fill: "bg-primary",
  },
  green: {
    track: "bg-green-deep",
    fill: "bg-warm",
  },
};

/**
 * A 0-100 bar. The fill is sized with inline-size from the inline start, so it
 * grows from the right in RTL. `label` is read by screen readers; pages show the
 * value as text next to it.
 */
export function ProgressBar({
  percent,
  label,
  surface = "light",
  size = "md",
  className,
  ...rest
}) {
  const value = clampPercent(percent);
  const look = LOOKS[surface] ?? LOOKS.light;
  return (
    <div
      {...rest}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cx(
        "overflow-hidden rounded-full forced-colors:border forced-colors:border-[CanvasText]",
        size === "lg" ? "h-3" : "h-2",
        look.track,
        className,
      )}
    >
      <div
        className={cx(
          "h-full rounded-full transition-[inline-size] duration-300 motion-reduce:transition-none forced-colors:bg-[CanvasText]",
          look.fill,
        )}
        style={{ inlineSize: `${value}%` }}
      />
    </div>
  );
}

// State is carried by shape as well as colour (B3): done is a solid bar, the
// current step is a taller gold bar, and steps not reached are outlines only.
const SEGMENTS = {
  light: {
    done: "h-2 bg-primary forced-colors:bg-[CanvasText]",
    current: "h-3 bg-warm forced-colors:bg-[Highlight]",
    todo: "h-2 border border-border-strong bg-transparent",
  },
  green: {
    done: "h-2 bg-on-green forced-colors:bg-[CanvasText]",
    current: "h-3 bg-warm forced-colors:bg-[Highlight]",
    todo: "h-2 border-[1.5px] border-on-green bg-transparent",
  },
};

/**
 * Segmented progress (quiz questions, Studio steps). `done` is a count or a list
 * of indexes; `current` is 0-based. `label` is required: it names the whole bar,
 * for example "Question 2 of 5", since the segments themselves are not read out.
 */
export function StepBar({
  total,
  done,
  current,
  label,
  surface = "light",
  className,
  ...rest
}) {
  const look = SEGMENTS[surface] ?? SEGMENTS.light;
  return (
    <div
      {...rest}
      role="img"
      aria-label={label}
      className={cx("flex items-center gap-1.5", className)}
    >
      {segmentStates({ total, done, current }).map((state, i) => (
        <span
          key={i}
          data-state={state}
          className={cx("block flex-1 rounded-full", look[state])}
        />
      ))}
    </div>
  );
}
