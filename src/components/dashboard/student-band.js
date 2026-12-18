"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { useBarColor } from "@/components/dashboard/student-shell";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";

/**
 * The green band that continues the student top bar on the student pages (60:2,
 * 69:2, 69:658) and ends in the stepped edge. It takes the academy's bar colour
 * when the shell has one. The shell leaves out its own edge on these routes.
 */
export function StudentBand({ children, className }) {
  const barColor = useBarColor();
  return (
    <>
      <div
        data-surface="green"
        style={barColor ? { backgroundColor: barColor } : undefined}
        className={cx("text-on-green", !barColor && "bg-surface-green")}
      >
        <div
          className={cx(
            "mx-auto w-full max-w-7xl px-4 pt-6 pb-8 sm:px-8 sm:pt-10",
            className,
          )}
        >
          {children}
        </div>
      </div>
      <CrenellatedEdge style={barColor ? { color: barColor } : undefined} />
    </>
  );
}

/** Back link on a band: white text, gold arrow only (B2). */
export function BandBackLink({ href, children }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-2 rounded-full text-base font-semibold text-on-green transition-colors hover:text-white"
    >
      <ArrowLeft
        className="h-5 w-5 text-warm rtl:-scale-x-100"
        aria-hidden="true"
      />
      <bdi>{children}</bdi>
    </Link>
  );
}

/** The band's h1: white display type. */
export function BandTitle({ children, className }) {
  return (
    <h1
      dir="auto"
      className={cx(
        "font-display text-4xl leading-tight break-words text-white sm:text-6xl",
        className,
      )}
    >
      {children}
    </h1>
  );
}
