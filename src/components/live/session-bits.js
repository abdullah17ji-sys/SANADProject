"use client";

import { useTranslations } from "next-intl";
import { cx } from "@/components/courses/ui";

/**
 * A session's date and time in the VIEWER'S time zone ("Thu 12 Nov, 18:00").
 * Gregorian in both languages (decided 2026-10-08).
 */
export function formatSessionTime(iso, locale) {
  return new Intl.DateTimeFormat(
    locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB",
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    },
  ).format(new Date(iso));
}

function clock(iso, locale) {
  return new Intl.DateTimeFormat(
    locale === "ar" ? "ar-SA-u-nu-latn" : "en-GB",
    {
      hour: "2-digit",
      minute: "2-digit",
    },
  ).format(new Date(iso));
}

/** "Thu 12 Nov, 18:00 - 19:30" in the viewer's time zone. */
export function SessionTimeRange({ start, minutes, locale }) {
  const end = new Date(Date.parse(start) + minutes * 60_000).toISOString();
  return (
    <time dateTime={start} suppressHydrationWarning>
      {formatSessionTime(start, locale)} - {clock(end, locale)}
    </time>
  );
}

/** Server and browser may be in different time zones: the browser's text wins. */
export function SessionTime({ iso, locale }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {formatSessionTime(iso, locale)}
    </time>
  );
}

const PHASE_STYLE = {
  live: "bg-danger text-danger-foreground",
  open: "bg-primary/10 text-primary",
  upcoming: "bg-paper-sunken text-ink-soft",
  ended: "bg-paper-sunken text-ink-muted",
  missed: "bg-warm-50 text-gold-text",
  cancelled: "bg-paper-sunken text-ink-muted line-through",
};

export function PhaseBadge({ phase }) {
  const t = useTranslations("Live");
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-3 py-0.5 text-sm font-semibold whitespace-nowrap",
        PHASE_STYLE[phase],
      )}
    >
      {t(`phase.${phase}`)}
    </span>
  );
}
