import Link from "next/link";
import { cx } from "@/components/courses/ui";

// Active vs inactive differs by fill shape, not hue alone: an outlined pill on light
// surfaces becomes a solid ink pill; on green a bare label becomes a solid gold pill.
// Text on gold is warm-foreground, dark in both themes. The transparent borders keep
// an edge in forced-colours mode.
const SURFACES = {
  light: {
    on: "border-2 border-ink bg-ink text-paper",
    off: "border border-border-strong bg-transparent text-ink hover:bg-paper-sunken",
  },
  green: {
    on: "border-2 border-transparent bg-warm font-bold text-warm-foreground",
    off: "border-2 border-transparent text-on-green hover:bg-white/10",
  },
};

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-base leading-tight font-semibold transition-colors duration-200";

/**
 * Nav pill (with `href`, active gets aria-current="page") or filter pill
 * (a toggle button, active gets aria-pressed="true"). 44px tall. Green pills mark
 * themselves data-surface="green", so their focus ring is white wherever they sit.
 * Passing `onClick` needs a client component parent.
 */
export function Pill({
  href,
  active = false,
  surface = "light",
  className,
  children,
  ...rest
}) {
  const look = SURFACES[surface] ?? SURFACES.light;
  const classes = cx(BASE, active ? look.on : look.off, className);
  const surfaceProps = surface === "green" ? { "data-surface": "green" } : {};
  if (href) {
    return (
      <Link
        {...rest}
        {...surfaceProps}
        href={href}
        aria-current={active ? "page" : undefined}
        className={classes}
      >
        {children}
      </Link>
    );
  }
  return (
    <button
      {...rest}
      {...surfaceProps}
      type="button"
      aria-pressed={active}
      className={classes}
    >
      {children}
    </button>
  );
}
