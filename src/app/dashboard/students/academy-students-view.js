"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Search, Users } from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";
import { Pill } from "@/components/ui/pill";
import { ProgressBar } from "@/components/ui/progress";
import { StatsRow } from "@/components/ui/stats-row";
import { EmptyCard } from "@/components/ui/states";
import { initials } from "@/lib/profiles/photo";

const SORTS = ["recent", "name", "course", "progress"];

/** Students across the academy (Figma 58:451 / 58:767). */
export function AcademyStudentsView({ data, academyName }) {
  const t = useTranslations("AcademyStudents");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  const [courseId, setCourseId] = useState("all");

  const { enrollments, courses } = data;

  const countByCourse = useMemo(() => {
    const m = new Map();
    for (const e of enrollments)
      m.set(e.courseId, (m.get(e.courseId) ?? 0) + 1);
    return m;
  }, [enrollments]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enrollments.filter(
      (e) =>
        (courseId === "all" || e.courseId === courseId) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          e.courseTitle.toLowerCase().includes(q)),
    );
    if (sort === "name")
      list.sort((a, b) => a.name.localeCompare(b.name, locale));
    if (sort === "course")
      list.sort((a, b) => a.courseTitle.localeCompare(b.courseTitle, locale));
    if (sort === "progress")
      list.sort((a, b) => b.progressPercent - a.progressPercent);
    return list; // "recent" keeps the repository's order (newest first)
  }, [enrollments, query, sort, courseId, locale]);

  const total = enrollments.length;
  const uniqueStudents = new Set(enrollments.map((e) => e.studentId)).size;
  const coursesWithStudents = countByCourse.size;
  const avgProgress = total
    ? Math.round(
        enrollments.reduce((sum, e) => sum + e.progressPercent, 0) / total,
      )
    : 0;
  const quizzesTaken = enrollments.reduce((sum, e) => sum + e.quizzesTaken, 0);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-10 p-4 sm:p-8">
      <div className="space-y-8">
        <header className="border-b-[3px] border-ink pb-6">
          <h1 className="font-display text-5xl text-ink sm:text-6xl">
            {t("title")}
          </h1>
          <p className="mt-2 text-base text-ink-soft">
            {academyName ? (
              <>
                <bdi className="font-bold text-ink">{academyName}</bdi>
                {" - "}
              </>
            ) : null}
            {t("subtitle")}
          </p>
        </header>

        <StatsRow
          items={[
            {
              key: "students",
              value: uniqueStudents,
              label: t("stats.students"),
              hint: t("stats.coursesWithStudents", {
                count: coursesWithStudents,
              }),
            },
            {
              key: "enrollments",
              value: total,
              label: t("stats.enrollments"),
            },
            {
              key: "progress",
              value: `${avgProgress}%`,
              label: t("stats.avgProgress"),
            },
            {
              key: "quizzes",
              value: quizzesTaken,
              label: t("stats.quizzes"),
            },
          ]}
        />
      </div>

      <section className="space-y-6" aria-label={t("title")}>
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
              <Pill
                key={key}
                active={sort === key}
                onClick={() => setSort(key)}
              >
                {t(`sort.${key}`)}
              </Pill>
            ))}
          </div>
        </div>

        {courses.length > 0 ? (
          <div
            role="group"
            aria-label={t("courseFilter")}
            className="flex flex-wrap gap-2"
          >
            <Pill
              active={courseId === "all"}
              onClick={() => setCourseId("all")}
            >
              {t("allCourses")}
              <span className="tabular-nums opacity-80">{total}</span>
            </Pill>
            {courses
              .filter((c) => countByCourse.has(c.id))
              .map((c) => (
                <Pill
                  key={c.id}
                  active={courseId === c.id}
                  onClick={() => setCourseId(c.id)}
                >
                  <bdi>{c.title}</bdi>
                  <span className="tabular-nums opacity-80">
                    {countByCourse.get(c.id)}
                  </span>
                </Pill>
              ))}
          </div>
        ) : null}

        {/* Announces the count as search and filters change the list. */}
        <p role="status" className="sr-only">
          {t("resultCount", { count: rows.length })}
        </p>

        {total === 0 ? (
          <EmptyCard
            as="h2"
            icon={Users}
            title={t("emptyTitle")}
            body={t("emptyBody")}
          />
        ) : rows.length === 0 ? (
          <EmptyCard
            as="h2"
            icon={Search}
            title={t("noResultsTitle")}
            body={t("noResultsBody")}
          />
        ) : (
          <ul className="divide-y divide-border border-t-[3px] border-ink">
            {rows.map((e) => (
              <StudentRow key={e.id} e={e} t={t} locale={locale} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StudentRow({ e, t, locale }) {
  const name = e.name || t("unnamed");
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
      <span
        aria-hidden="true"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-bold text-primary"
      >
        {initials(e.name)}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <Link
          href={`/dashboard/students/${e.studentId}`}
          dir="auto"
          className="block truncate text-lg font-bold text-ink underline-offset-4 hover:underline"
        >
          {name}
        </Link>
        <p className="text-sm text-ink-muted">
          {formatDate(e.enrolledAt, locale)}
        </p>
      </div>
      <div className="min-w-0 flex-1 basis-56">
        <Link
          href={`/dashboard/courses/${e.courseId}/students`}
          dir="auto"
          className="block truncate text-sm font-bold text-ink underline-offset-4 hover:underline"
        >
          {e.courseTitle}
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <ProgressBar
            percent={e.progressPercent}
            label={t("progressOf", { name })}
            className="flex-1"
          />
          <span className="w-12 text-end text-sm font-bold text-ink tabular-nums">
            {e.progressPercent}%
          </span>
        </div>
      </div>
      <p
        className={cx(
          "w-28 text-sm",
          e.quizzesTaken ? "text-ink-soft" : "text-ink-muted",
        )}
      >
        {t("quizzes", { count: e.quizzesTaken })}
      </p>
    </li>
  );
}
