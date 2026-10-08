"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  ChevronRight,
  GraduationCap,
  Search,
  Target,
  Trophy,
  Users,
} from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";

const SORTS = ["recent", "name", "course", "progress"];

function initials(name) {
  const words = (name || "?").trim().split(/\s+/);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)
  ).toUpperCase();
}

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
    <div className="mx-auto w-full max-w-5xl space-y-8 p-4 sm:p-8">
      <header className="space-y-4">
        <nav
          aria-label={t("breadcrumb")}
          className="flex items-center gap-1 text-xs text-ink-muted"
        >
          <Link
            href="/dashboard"
            className="rounded-lg px-1.5 py-0.5 hover:text-ink"
          >
            {t("home")}
          </Link>
          <ChevronRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
          <span className="px-1.5 font-medium text-ink">{t("title")}</span>
        </nav>
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warm-200 bg-warm-50 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-warm-800 uppercase">
            <Users className="h-3 w-3" aria-hidden="true" />
            {t("eyebrow")}
          </span>
          <h1 className="mt-3 font-display text-4xl text-ink sm:text-[40px]">
            {t("title")}{" "}
            {academyName ? (
              <span className="relative inline-block font-sans">
                {academyName}
                <span
                  className="absolute inset-x-0 bottom-1 -z-10 h-2 rounded-full bg-warm-300/60"
                  aria-hidden="true"
                />
              </span>
            ) : null}
          </h1>
          <p className="mt-3 text-base text-ink-soft">{t("subtitle")}</p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          icon={Users}
          tone="warm"
          label={t("stats.enrollments")}
          value={total}
        />
        <Stat
          icon={GraduationCap}
          tone="soft"
          label={t("stats.students")}
          value={uniqueStudents}
          hint={t("stats.coursesWithStudents", { count: coursesWithStudents })}
        />
        <Stat
          icon={Target}
          tone="green"
          label={t("stats.avgProgress")}
          value={`${avgProgress}%`}
        />
        <Stat
          icon={Trophy}
          tone="warm"
          label={t("stats.quizzes")}
          value={quizzesTaken}
        />
      </div>

      <section className="space-y-4">
        <div className="shadow-soft flex flex-wrap items-center gap-2 rounded-[2rem] border border-border bg-paper-raised p-2">
          <label className="relative min-w-48 flex-1">
            <span className="sr-only">{t("searchLabel")}</span>
            <Search
              className="pointer-events-none absolute inset-y-0 start-3 my-auto h-3.5 w-3.5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="h-9 w-full rounded-full bg-warm-50/60 ps-9 pe-3 text-sm text-ink outline-none placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <div
            role="group"
            aria-label={t("sortLabel")}
            className="flex gap-1 rounded-full bg-warm-50/60 p-0.5"
          >
            {SORTS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSort(key)}
                aria-pressed={sort === key}
                className={cx(
                  "inline-flex h-7 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors",
                  sort === key
                    ? "shadow-soft bg-paper-raised text-ink"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                {t(`sort.${key}`)}
              </button>
            ))}
          </div>
        </div>

        {courses.length > 0 ? (
          <div
            role="group"
            aria-label={t("courseFilter")}
            className="flex flex-wrap gap-2"
          >
            <Chip
              active={courseId === "all"}
              count={total}
              onClick={() => setCourseId("all")}
            >
              {t("allCourses")}
            </Chip>
            {courses
              .filter((c) => countByCourse.has(c.id))
              .map((c) => (
                <Chip
                  key={c.id}
                  active={courseId === c.id}
                  count={countByCourse.get(c.id)}
                  onClick={() => setCourseId(c.id)}
                >
                  {c.title}
                </Chip>
              ))}
          </div>
        ) : null}

        {total === 0 ? (
          <Empty icon={Users} title={t("emptyTitle")} body={t("emptyBody")} />
        ) : rows.length === 0 ? (
          <Empty
            icon={Search}
            title={t("noResultsTitle")}
            body={t("noResultsBody")}
          />
        ) : (
          <ul className="shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised">
            {rows.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center gap-4 border-t border-border/60 px-5 py-4 first:border-t-0"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warm-50 text-xs font-bold text-warm-800 ring-1 ring-warm-200/70">
                  {initials(e.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/dashboard/students/${e.studentId}`}
                    className="block truncate text-base font-semibold text-ink hover:underline"
                  >
                    {e.name || t("unnamed")}
                  </Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
                    <Link
                      href={`/dashboard/courses/${e.courseId}/students`}
                      className="inline-flex max-w-full items-center gap-1.5 font-semibold text-warm-800 hover:underline"
                    >
                      <BookOpen
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{e.courseTitle}</span>
                    </Link>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3 w-3" aria-hidden="true" />
                      {formatDate(e.enrolledAt, locale)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <GraduationCap className="h-3 w-3" aria-hidden="true" />
                      {t("quizzes", { count: e.quizzesTaken })}
                    </span>
                  </p>
                </div>
                <div className="flex w-full items-center gap-2 sm:w-52">
                  <span className="w-10 text-end font-display text-xs text-ink tabular-nums">
                    {e.progressPercent}%
                  </span>
                  <div
                    role="progressbar"
                    aria-valuenow={e.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t("progressOf", {
                      name: e.name || t("unnamed"),
                    })}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-warm-100"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#f09f42] to-[#d56f15]"
                      style={{ width: `${e.progressPercent}%` }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const TONES = {
  warm: "bg-warm-100 text-warm-800",
  soft: "bg-warm-50 text-warm-800",
  green: "bg-primary-soft text-primary",
};

function Stat({ icon: Icon, tone, label, value, hint }) {
  return (
    <div className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-5">
      <div className="flex items-start justify-between gap-3">
        <span
          className={cx(
            "flex h-10 w-10 items-center justify-center rounded-full",
            TONES[tone],
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 text-end">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
            {label}
          </p>
          <p className="mt-1 font-display text-3xl text-ink tabular-nums">
            {value}
          </p>
        </div>
      </div>
      {hint ? <p className="mt-2 text-[11px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function Chip({ active, count, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "inline-flex h-8 items-center gap-2 rounded-full px-3 text-xs font-semibold transition-colors",
        active
          ? "shadow-soft bg-ink text-paper"
          : "text-ink-soft hover:bg-paper-sunken",
      )}
    >
      <span
        className={cx(
          "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold",
          active ? "bg-warm-300 text-ink" : "bg-warm-100 text-warm-800",
        )}
      >
        {count}
      </span>
      {children}
    </button>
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
