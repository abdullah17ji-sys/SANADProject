import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cx } from "@/components/courses/ui";

/** Nothing here yet: a title that says so, one line on what to do, and the action. */
export function EmptyCard({
  icon: Icon,
  title,
  body,
  action,
  as: Heading = "h3",
  className,
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border-strong px-6 py-10 text-center",
        className,
      )}
    >
      {Icon ? (
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-gold-text">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
      ) : null}
      <Heading className="font-display text-xl text-ink">{title}</Heading>
      {body ? (
        <p className="max-w-prose text-base text-ink-soft">{body}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Placeholder lines while a row loads. Hidden from assistive tech: the page
 * announces loading once (for example with aria-busy on the list), not per row.
 */
export function SkeletonRow({ lines = 2, className }) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "flex items-center gap-4 py-4 motion-safe:animate-pulse",
        className,
      )}
    >
      <span className="h-11 w-11 shrink-0 rounded-full bg-paper-sunken" />
      <span className="flex flex-1 flex-col gap-2">
        {Array.from({ length: lines }, (_, i) => (
          <span
            key={i}
            className={cx(
              "block h-3.5 rounded-full bg-paper-sunken",
              i === 0 ? "w-2/3" : "w-1/3",
            )}
          />
        ))}
      </span>
    </div>
  );
}

/** What went wrong and how to fix it. role="alert" so it is read out at once. */
export function InlineError({ title, children, action, className }) {
  return (
    <div
      role="alert"
      className={cx(
        "flex items-start gap-3 rounded-lg border-s-4 border-danger bg-danger/10 p-4 text-ink",
        className,
      )}
    >
      <AlertCircle
        className="mt-0.5 h-5 w-5 shrink-0 text-danger"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-bold">{title}</p> : null}
        <div className="text-base">{children}</div>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}

const TOAST_ICONS = {
  success: { Icon: CheckCircle2, className: "text-on-green" },
  info: { Icon: Info, className: "text-on-green" },
  danger: { Icon: AlertCircle, className: "text-warm" },
};

/**
 * A short confirmation ("Saved"). role="status" is polite: keep the toast mounted
 * and change its text, or mount it with the text, so it is announced once.
 * The dismiss button only renders when there is something to call.
 */
export function Toast({
  tone = "success",
  children,
  onDismiss,
  dismissLabel,
  className,
}) {
  const { Icon, className: iconClass } =
    TOAST_ICONS[tone] ?? TOAST_ICONS.success;
  return (
    <div
      role="status"
      data-surface="dark"
      className={cx(
        "shadow-lifted flex min-h-14 items-center gap-3 rounded-full bg-surface-dark ps-5 text-base font-semibold text-white",
        onDismiss ? "pe-1.5" : "pe-5",
        className,
      )}
    >
      <Icon className={cx("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
      <span className="min-w-0 flex-1 py-3">{children}</span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-on-green hover:bg-white/10"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
