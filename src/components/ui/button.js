import Link from "next/link";
import { cx } from "@/components/courses/ui";

// Text on gold is warm-foreground (#141f1b in both themes; ink turns light in dark
// mode). The ring around a gold button is ink or white, never gold. The transparent
// border keeps a visible edge in forced-colours mode, where fills are dropped.
const KINDS = {
  gold: "border-2 border-transparent bg-warm text-warm-foreground hover:brightness-95",
  green:
    "border-2 border-transparent bg-surface-green text-white hover:bg-green-deep",
  outline: "border-2 border-current bg-transparent hover:bg-ink/5",
  dark: "border-2 border-transparent bg-ink text-paper hover:bg-ink-soft",
};
const OUTLINE_ON_GREEN =
  "border-2 border-current bg-transparent text-white hover:bg-white/10";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 py-2 text-center text-base leading-tight font-bold transition-[background-color,filter] duration-200 " +
  "disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50";

/**
 * 44px button in four kinds. With `href` it renders a Next link; a disabled link
 * renders as a plain span, since <a disabled> stays focusable and clickable.
 * `surface="green"` marks the button as sitting on green, so its focus ring is
 * white and the outline kind turns white.
 * Passing `onClick` needs a client component parent, like any event handler.
 */
export function Button({
  kind = "gold",
  surface,
  href,
  type = "button",
  disabled = false,
  className,
  children,
  ...rest
}) {
  const onGreen = surface === "green";
  const look =
    kind === "outline" && onGreen
      ? OUTLINE_ON_GREEN
      : (KINDS[kind] ?? KINDS.gold);
  const classes = cx(BASE, look, className);
  const surfaceProps = onGreen ? { "data-surface": "green" } : {};

  if (href && disabled) {
    return (
      <span
        {...rest}
        {...surfaceProps}
        aria-disabled="true"
        className={classes}
      >
        {children}
      </span>
    );
  }
  if (href) {
    return (
      <Link {...rest} {...surfaceProps} href={href} className={classes}>
        {children}
      </Link>
    );
  }
  return (
    <button
      {...rest}
      {...surfaceProps}
      type={type}
      disabled={disabled}
      className={classes}
    >
      {children}
    </button>
  );
}
