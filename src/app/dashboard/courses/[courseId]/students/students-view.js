"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Award,
  CalendarDays,
  Gauge,
  ListChecks,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import { cx, formatDate, input } from "@/components/courses/ui";

const SORTS = ["recent", "name", "progress"];

export function StudentsView({ data, materialCount }) {
  const t = useTranslations("CourseStudents");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? data.students.filter((s) => s.name.toLowerCase().includes(q))
      : [...data.students];
    if (sort === "name")
      list.sort((a, b) => a.name.localeCompare(b.name, locale));
    if (sort === "progress")
      list.sort((a, b) => b.progressPercent - a.progressPercent);
    return list; // "recent" is the repository's order (newest enrolment first)
  }, [data.students, query, sort, locale]);

  const { summary } = data;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat icon={Users} label={t("stats.students")} value={summary.total} />
        <Stat
          icon={Gauge}
          label={t("stats.avgProgress")}
          value={`${summary.avgProgress}%`}
          hint={t("stats.outOfMaterials", { count: materialCount })}
        />
        <Stat
          icon={Award}
          label={t("stats.attempts")}
          value={summary.attemptsTotal}
          hint={t("stats.outOfQuizzes", { count: data.quizCount })}
        />
      </div>

      <div className="shadow-soft flex flex-wrap items-center gap-3 rounded-[2rem] border border-border bg-paper-raised p-2 ps-4">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">{t("searchLabel")}</span>
          <Search
            className="pointer-events-none absolute inset-y-0 start-0 my-auto h-4 w-4 text-ink-faint"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className={cx(
              input,
              "h-9 border-0 bg-transparent ps-6 focus:border-0",
            )}
          />
        </label>
        <div role="group" aria-label={t("sortLabel")} className="flex gap-1">
          {SORTS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSort(key)}
              aria-pressed={sort === key}
              className={cx(
                "inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold transition-colors",
                sort === key
                  ? "bg-ink text-paper"
                  : "text-ink-soft hover:bg-paper-sunken hover:text-ink",
              )}
            >
              {t(`sort.${key}`)}
            </button>
          ))}
        </div>
      </div>

      {data.students.length === 0 ? (
        <Empty icon={Users} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : rows.length === 0 ? (
        <Empty
          icon={Search}
          title={t("noResultsTitle")}
          body={t("noResultsBody", { query })}
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li
              key={s.id}
              className="shadow-soft flex flex-wrap items-center gap-4 rounded-[2rem] border border-border bg-paper-raised p-4"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800">
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-ink">
                  {s.name || t("unnamed")}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3 w-3" aria-hidden="true" />
                    {formatDate(s.enrolledAt, locale)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ListChecks className="h-3 w-3" aria-hidden="true" />
                    {t("attempts", { count: s.quizAttempts })}
                  </span>
                  {s.avgScore != null ? (
                    <span>{t("avgScore", { score: s.avgScore })}</span>
                  ) : null}
                </p>
              </div>
              <div className="flex w-full items-center gap-3 sm:w-64">
                <div
                  role="progressbar"
                  aria-valuenow={s.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t("progressOf", { name: s.name || t("unnamed") })}
                  className="h-2 flex-1 overflow-hidden rounded-full bg-paper-sunken"
                >
                  <div
                    className="h-full rounded-full bg-warm"
                    style={{ width: `${s.progressPercent}%` }}
                  />
                </div>
                <span className="w-10 text-end text-xs font-semibold text-ink-soft tabular-nums">
                  {s.progressPercent}%
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <div className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-5">
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-warm-50 text-warm-800">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        {label}
      </div>
      <p className="mt-3 font-display text-4xl text-ink tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function Empty({ icon: Icon, title, body }) {
  return (
    <div className="flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-4 text-base font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">{body}</p>
    </div>
  );
}
