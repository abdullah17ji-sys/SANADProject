"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Clock, Radio, Video } from "lucide-react";
import { btnPrimary, card, cx } from "@/components/courses/ui";
import { PhaseBadge, SessionTimeRange } from "@/components/live/session-bits";
import { useLiveCall } from "@/components/live/live-call-provider";

const REFRESH_MS = 30_000;

export function StudentLiveView({ courseId, state }) {
  const t = useTranslations("Live");
  const router = useRouter();
  const liveCall = useLiveCall();
  const live = state.sessions.filter((s) => s.phase === "live");
  const upcoming = state.sessions.filter((s) =>
    ["upcoming", "open", "cancelled"].includes(s.phase),
  );
  const past = state.sessions
    .filter((s) => s.phase === "ended" || s.phase === "missed")
    .reverse();

  // A session that starts while the page is open shows its Join button without a reload.
  useEffect(() => {
    if (!upcoming.some((s) => s.phase === "open")) return undefined;
    const id = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [upcoming, router]);

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-10">
      <div>
        <h2 className="font-display text-3xl leading-tight text-ink sm:text-4xl">
          {t("student.title")}
        </h2>
        <p className="mt-1 text-[15px] text-ink-soft">
          {t("student.subtitle")}
        </p>
      </div>

      {live.map((s) => (
        <section
          key={s.id}
          className={cx(
            card,
            "flex flex-wrap items-center gap-4 ring-2 ring-danger/30",
          )}
        >
          <span className="relative flex h-3 w-3" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-danger" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-danger">
              {t("student.liveNow")}
            </p>
            <p className="truncate text-base font-semibold text-ink">
              <span dir="auto">{s.title}</span>
            </p>
          </div>
          {liveCall?.call?.session.id === s.id ? (
            // Already in this call (minimized): bring it back instead of joining again.
            <button
              type="button"
              onClick={liveCall.expand}
              className={btnPrimary}
            >
              {t("call.expand")}
            </button>
          ) : (
            <Link href={`/dashboard/live/${s.id}`} className={btnPrimary}>
              <Radio className="h-4 w-4" aria-hidden="true" />
              {t("student.join")}
            </Link>
          )}
        </section>
      ))}

      <List
        title={t("student.upcoming")}
        empty={t("student.noneUpcoming")}
        sessions={upcoming}
      />
      {past.length ? <List title={t("student.past")} sessions={past} /> : null}
    </div>
  );
}

function List({ title, empty, sessions }) {
  const t = useTranslations("Live");
  const locale = useLocale();
  return (
    <section className={cx(card, "p-0 sm:p-0")}>
      <h3 className="border-b border-border px-5 py-3 text-sm font-semibold text-ink">
        {title}
      </h3>
      {sessions.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {sessions.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-start gap-3 px-5 py-4"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-sunken text-ink-soft">
                <Video className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    className={cx(
                      "text-sm font-semibold",
                      s.phase === "cancelled"
                        ? "text-ink-muted line-through"
                        : "text-ink",
                    )}
                  >
                    <span dir="auto">{s.title}</span>
                  </p>
                  {s.phase !== "upcoming" ? (
                    <PhaseBadge
                      phase={s.phase === "open" ? "upcoming" : s.phase}
                    />
                  ) : null}
                </div>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-ink-muted">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <SessionTimeRange
                      start={s.scheduledDate}
                      minutes={s.durationMinutes}
                      locale={locale}
                    />
                  </span>
                </p>
                {s.description ? (
                  <p className="mt-1 text-[13px] text-ink-soft">
                    <span dir="auto">{s.description}</span>
                  </p>
                ) : null}
                {s.phase === "open" ? (
                  <p className="mt-1 text-[12px] text-ink-muted">
                    {t("student.waitingForHost")}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
