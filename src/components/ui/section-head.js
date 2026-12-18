import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cx } from "@/components/courses/ui";

/**
 * ExtraBold section heading over a 3px ink rule, with optional meta text and an
 * end-aligned link ("All courses"). The arrow flips in RTL.
 */
export function SectionHead({
  title,
  id,
  as: Heading = "h2",
  meta,
  link,
  className,
}) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b-[3px] border-ink pb-3",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <Heading id={id} className="font-display text-2xl text-ink">
          {title}
        </Heading>
        {meta ? <p className="text-sm text-ink-muted">{meta}</p> : null}
      </div>
      {link ? (
        <Link
          href={link.href}
          className="inline-flex min-h-6 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"
        >
          {link.label}
          <ArrowRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}
