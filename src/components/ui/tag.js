import { cx } from "@/components/courses/ui";

// Small text on tints: gold uses #914512 (gold-text), never the #ec9027 fill colour.
const TONES = {
  neutral: "bg-paper-sunken text-ink-soft",
  green: "bg-primary-soft text-primary",
  gold: "bg-warm-50 text-gold-text",
  danger: "bg-danger/10 text-danger",
  info: "bg-info/10 text-info",
  // White chip on a coloured tile or band ("Published" on course tiles).
  light: "bg-paper-raised text-ink",
};

/** A static label. Not interactive, so it can stay under the 24px target size. */
export function Tag({ tone = "neutral", className, children, ...rest }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-semibold whitespace-nowrap",
        TONES[tone] ?? TONES.neutral,
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}
