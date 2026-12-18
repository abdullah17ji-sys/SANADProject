"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Search, Users } from "lucide-react";
import { formatDate } from "@/components/courses/ui";
import { Pill } from "@/components/ui/pill";
import { ProgressBar } from "@/components/ui/progress";
import { StatsRow } from "@/components/ui/stats-row";
import { EmptyCard } from "@/components/ui/states";
import { initials } from "@/lib/profiles/photo";

const SORTS = ["recent", "name", "progress"];

/** The course's students tab (Figma 74:1305 / 74:1578). */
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
    <div className="space-y-8">
      <h2 className="sr-only">{t("stats.students")}</h2>
      <StatsRow
        items={[
          {
            key: "students",
            value: summary.total,
            label: t("stats.students"),
          },
          {
            key: "progress",
            value: `${summary.avgProgress}%`,
            label: t("stats.avgProgress"),
            hint: t("stats.outOfMaterials", { count: materialCount }),
          },
          {
            key: "attempts",
            value: summary.attemptsTotal,
            label: t("stats.attempts"),
            hint: t("stats.outOfQuizzes", { count: data.quizCount }),
          },
        ]}
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">{t("searchLabel")}</span>
          <Search
            className="pointer-events-none absolute inset-y-0 start-4 my-auto h-4 w-4 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="min-h-11 w-full rounded-full border border-border-strong bg-paper-raised ps-11 pe-4 text-base text-ink placeholder:text-ink-muted"
          />
        </label>
        <div
          role="group"
          aria-label={t("sortLabel")}
          className="flex flex-wrap gap-2"
        >
          {SORTS.map((key) => (
            <Pill key={key} active={sort === key} onClick={() => setSort(key)}>
              {t(`sort.${key}`)}
            </Pill>
          ))}
        </div>
      </div>

      {/* Announces the count as search and sort change the list. */}
      <p role="status" className="sr-only">
        {t("resultCount", { count: rows.length })}
      </p>

      {data.students.length === 0 ? (
        <EmptyCard icon={Users} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : rows.length === 0 ? (
        <EmptyCard
          icon={Search}
          title={t("noResultsTitle")}
          body={t("noResultsBody", { query })}
        />
      ) : (
        <ul className="divide-y divide-border border-t-[3px] border-ink">
          {rows.map((s) => {
            const name = s.name || t("unnamed");
            return (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4"
              >
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-bold text-primary"
                >
                  {initials(s.name)}
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <h3
                    dir="auto"
                    className="truncate text-lg font-bold text-ink"
                  >
                    {name}
                  </h3>
                  <p className="text-sm text-ink-muted">
                    {formatDate(s.enrolledAt, locale)}
                  </p>
                </div>
                <div className="flex min-w-48 flex-1 items-center gap-3">
                  <ProgressBar
                    percent={s.progressPercent}
                    label={t("progressOf", { name })}
                    className="flex-1"
                  />
                  <span className="w-12 text-end text-sm font-bold text-ink tabular-nums">
                    {s.progressPercent}%
                  </span>
                </div>
                <p className="w-36 text-sm text-ink-soft">
                  {s.avgScore != null ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="block text-3xl font-light text-ink tabular-nums rtl:font-normal"
                      >
                        {s.avgScore}%
                      </span>
                      <span className="sr-only">
                        {t("avgScore", { score: s.avgScore })}
                      </span>
                    </>
                  ) : null}
                  {t("attempts", { count: s.quizAttempts })}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
