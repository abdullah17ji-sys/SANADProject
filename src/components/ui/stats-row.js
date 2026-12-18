import { cx } from "@/components/courses/ui";

/**
 * Big numerals with a text label and optional hint, split by hairlines (R09 home).
 * Each label is real text in a <dt>, so nothing depends on colour. Light numerals
 * in Latin; Arabic numerals get Regular weight so ٣ and ٦ don't thin out (m4).
 * Two columns on phones, one row from sm up.
 */
export function StatsRow({ items, className }) {
  return (
    <dl
      className={cx(
        "grid grid-cols-2 gap-x-6 gap-y-8 sm:flex sm:gap-0",
        className,
      )}
    >
      {items.map((item, i) => (
        <div
          key={item.key ?? i}
          className="flex min-w-0 flex-col border-border sm:flex-1 sm:border-s sm:px-6 sm:first:border-s-0 sm:first:ps-0"
        >
          <dt className="mt-3 text-base font-semibold text-ink">
            {item.label}
          </dt>
          <dd className="order-first text-4xl font-light text-ink tabular-nums sm:text-6xl rtl:font-normal">
            {item.value}
          </dd>
          {item.hint ? (
            <dd className="mt-1 text-sm text-ink-muted">{item.hint}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
