"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { GraduationCap, Archive } from "lucide-react";
import { btnPrimary, card, cx, formatDate } from "@/components/courses/ui";
import { ProgressBar } from "@/components/courses/progress-bar";

export function LearningView({ items }) {
  const t = useTranslations("Learning");
  const locale = useLocale();

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">
        {t("learning.title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("learning.subtitle")}</p>

      {items.length === 0 ? (
        <div
          className={cx(
            card,
            "mt-6 flex flex-col items-center py-12 text-center",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-ink">
            {t("learning.emptyTitle")}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-ink-soft">
            {t("learning.emptyBody")}
          </p>
          <Link href="/dashboard/explore" className={cx(btnPrimary, "mt-5")}>
            {t("nav.explore")}
          </Link>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {items.map((e) => (
            <li key={e.enrollmentId}>
              <Link
                href={`/dashboard/explore/${e.courseId}`}
                className={cx(
                  card,
                  "block h-full transition-colors hover:border-primary/40",
                )}
              >
                <p className="truncate text-[12px] font-medium text-ink-muted">
                  {[e.academyName, e.category].filter(Boolean).join(" · ")}
                </p>
                <h2 className="mt-1 text-[15px] font-semibold break-words text-ink">
                  {e.title}
                </h2>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                  <span>
                    {t("learning.joined", {
                      date: formatDate(e.enrolledAt, locale),
                    })}
                  </span>
                  {e.archived ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 font-semibold text-warning">
                      <Archive className="h-3 w-3" aria-hidden="true" />
                      {t("badges.archived")}
                    </span>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <ProgressBar
                    percent={e.progressPercent}
                    label={t("learning.progressOf", { title: e.title })}
                    className="flex-1"
                  />
                  <span className="w-10 text-end text-xs font-semibold text-ink-soft tabular-nums">
                    {e.progressPercent}%
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
