import { cx } from "@/components/courses/ui";

/** Rounded card with an icon + title header, used across the course pages. */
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
        "shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised",
        className,
      )}
    >
      <header className="flex items-start justify-between gap-4 border-b border-border/60 px-6 py-5">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="font-display text-xl leading-tight tracking-tight text-ink">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {action}
      </header>
      <div className={cx("p-6", bodyClassName)}>{children}</div>
    </section>
  );
}
