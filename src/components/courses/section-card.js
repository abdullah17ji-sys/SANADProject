import { cx } from "@/components/courses/ui";

/**
 * White card with a display h2 header (bold redesign, 72:2), used across the
 * course pages. The icon is optional and sits in a soft gold circle.
 */
export function SectionCard({
  icon: Icon,
  title,
  subtitle,
  action,
  className,
  bodyClassName,
  children,
}) {
  return (
    <section
      className={cx(
        "overflow-hidden rounded-3xl border border-border bg-paper-raised",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 px-6 pt-6">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warm-50 text-gold-text">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="font-display text-2xl text-ink">{title}</h2>
            {subtitle ? (
              <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {action}
      </header>
      <div className={cx("p-6", bodyClassName)}>{children}</div>
    </section>
  );
}
