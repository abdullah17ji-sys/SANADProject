"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Clock, Radio, Video } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { PhaseBadge, SessionTimeRange } from "@/components/live/session-bits";
import { useLiveCall } from "@/components/live/live-call-provider";
import { Button } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/section-head";
import { EmptyCard } from "@/components/ui/states";

const REFRESH_MS = 30_000;

/** Weekday, day and month of a session in the viewer's time zone (Gregorian, Latin digits). */
function dateParts(iso, locale) {
  const fmt = (opts) =>
    new Intl.DateTimeFormat(
      locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB",
      opts,
    ).format(new Date(iso));
  return {
    weekday: fmt({ weekday: "long" }),
    day: fmt({ day: "numeric" }),
    month: fmt({ month: "long" }),
    shortMonth: fmt({ month: "short" }),
  };
}

export function StudentLiveView({ state }) {
  const t = useTranslations("Live");
  const router = useRouter();
  const live = state.sessions.filter((s) => s.phase === "live");
  const upcoming = state.sessions.filter((s) =>
    ["upcoming", "open", "cancelled"].includes(s.phase),
  );
  const past = state.sessions
    .filter((s) => s.phase === "ended" || s.phase === "missed")
    .reverse();
  // The next session that will happen gets the hero (67:672); the rest list below.
  const next = live.length
    ? null
    : (upcoming.find((s) => s.phase !== "cancelled") ?? null);
  const later = upcoming.filter((s) => s !== next);

  // A session that starts while the page is open shows its Join button without a reload.
  useEffect(() => {
    if (!upcoming.some((s) => s.phase === "open")) return undefined;
    const id = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [upcoming, router]);

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 space-y-10 p-4 sm:p-8">
      {live.map((s) => (
        <SessionHero key={s.id} session={s} live />
      ))}
      {next ? <SessionHero session={next} /> : null}

      {later.length || (!next && !live.length) ? (
        <section className="space-y-4">
          <SectionHead title={t("student.upcoming")} />
          {later.length ? (
            <SessionList sessions={later} />
          ) : (
            <EmptyCard icon={Video} title={t("student.noneUpcoming")} />
          )}
        </section>
      ) : null}

      {past.length ? (
        <section className="space-y-4">
          <SectionHead title={t("student.past")} />
          <SessionList sessions={past} />
        </section>
      ) : null}
    </div>
  );
}

/** The live or next session: dark panel with the title, green date block (67:672). */
function SessionHero({ session: s, live = false }) {
  const t = useTranslations("Live");
  const locale = useLocale();
  const liveCall = useLiveCall();
  const parts = dateParts(s.scheduledDate, locale);
  const inCall = liveCall?.call?.session.id === s.id;

  return (
    <section
      aria-labelledby={`session-${s.id}`}
      className={cx(
        "grid overflow-hidden rounded-3xl md:grid-cols-[minmax(0,1fr)_16rem]",
        live && "ring-4 ring-danger",
      )}
    >
      <div
        data-surface="dark"
        className="flex flex-col gap-4 bg-surface-dark p-6 text-white sm:p-8"
      >
        <p className="inline-flex items-center gap-2 text-base font-semibold text-white">
          {live ? (
            <span className="relative flex h-3 w-3" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-danger" />
            </span>
          ) : (
            <span
              className="h-2.5 w-2.5 rounded-full bg-warm"
              aria-hidden="true"
            />
          )}
          {live ? t("student.liveNow") : t("student.next")}
        </p>
        <h2
          id={`session-${s.id}`}
          dir="auto"
          className="font-display text-3xl leading-tight break-words text-white sm:text-4xl"
        >
          {s.title}
        </h2>
        {s.description ? (
          <p dir="auto" className="max-w-prose text-base text-white/85">
            {s.description}
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {live ? (
            inCall ? (
              // Already in this call (minimized): bring it back instead of joining again.
              <Button kind="gold" onClick={liveCall.expand}>
                {t("call.expand")}
              </Button>
            ) : (
              <Button kind="gold" href={`/dashboard/live/${s.id}`}>
                <Radio className="h-5 w-5" aria-hidden="true" />
                {t("student.join")}
              </Button>
            )
          ) : s.phase === "open" ? (
            <p className="text-base text-white/85">
              {t("student.waitingForHost")}
            </p>
          ) : null}
        </div>
      </div>

      <div
        data-surface="green"
        className="flex flex-col items-center justify-center gap-1 bg-surface-green p-6 text-center text-on-green"
      >
        <time
          dateTime={s.scheduledDate}
          suppressHydrationWarning
          className="flex flex-col items-center"
        >
          <span suppressHydrationWarning className="text-lg font-semibold">
            {parts.weekday}
          </span>
          <span
            suppressHydrationWarning
            className="font-display text-5xl leading-none font-light text-warm tabular-nums"
          >
            {parts.day}
          </span>
          <span
            suppressHydrationWarning
            className="font-display text-2xl text-white"
          >
            {parts.month}
          </span>
        </time>
        <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-green-deep px-4 py-1.5 text-sm font-semibold text-white">
          <Clock className="h-4 w-4" aria-hidden="true" />
          <SessionTimeRange
            start={s.scheduledDate}
            minutes={s.durationMinutes}
            locale={locale}
          />
        </p>
      </div>
    </section>
  );
}

/** Sessions as rows with a date tile (67:672 "Past sessions"). */
function SessionList({ sessions }) {
  const t = useTranslations("Live");
  const locale = useLocale();
  return (
    <ul className="divide-y divide-border">
      {sessions.map((s) => {
        const parts = dateParts(s.scheduledDate, locale);
        return (
          <li key={s.id} className="flex items-start gap-4 py-4">
            <time
              dateTime={s.scheduledDate}
              suppressHydrationWarning
              className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-paper-sunken text-ink"
            >
              <span suppressHydrationWarning className="text-sm text-ink-muted">
                {parts.shortMonth}
              </span>
              <span
                suppressHydrationWarning
                className="text-2xl leading-none font-light tabular-nums rtl:font-normal"
              >
                {parts.day}
              </span>
            </time>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  dir="auto"
                  className={cx(
                    "font-display text-xl break-words",
                    s.phase === "cancelled"
                      ? "text-ink-muted line-through"
                      : "text-ink",
                  )}
                >
                  {s.title}
                </h3>
                {s.phase !== "upcoming" ? (
                  <PhaseBadge
                    phase={s.phase === "open" ? "upcoming" : s.phase}
                  />
                ) : null}
              </div>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-muted">
                <Clock className="h-4 w-4" aria-hidden="true" />
                <SessionTimeRange
                  start={s.scheduledDate}
                  minutes={s.durationMinutes}
                  locale={locale}
                />
              </p>
              {s.description ? (
                <p dir="auto" className="mt-1 text-base text-ink-soft">
                  {s.description}
                </p>
              ) : null}
              {s.phase === "open" ? (
                <p className="mt-1 text-sm text-ink-muted">
                  {t("student.waitingForHost")}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
