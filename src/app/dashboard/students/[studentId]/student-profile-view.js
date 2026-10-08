"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Award,
  BookOpen,
  ChevronRight,
  ExternalLink,
  Gauge,
  Trophy,
} from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";

function initials(name) {
  const words = (name || "?").trim().split(/\s+/);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)
  ).toUpperCase();
}

export function StudentProfileView({ student }) {
  const t = useTranslations("StudentProfile");
  const locale = useLocale();
  const name = student.name || t("unnamed");
  const avgProgress = Math.round(
    student.courses.reduce((sum, c) => sum + c.progressPercent, 0) /
      student.courses.length,
  );
  const activeCerts = student.certificates.filter(
    (c) => c.status !== "revoked",
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 p-4 sm:p-8">
      <header className="space-y-4">
        <nav
          aria-label={t("breadcrumb")}
          className="flex items-center gap-1 text-xs text-ink-muted"
        >
          <Link
            href="/dashboard/students"
            className="rounded-lg px-1.5 py-0.5 hover:text-ink"
          >
            {t("students")}
          </Link>
          <ChevronRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
          <span className="px-1.5 font-medium text-ink">{name}</span>
        </nav>
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-warm-50 text-lg font-bold text-warm-800 ring-1 ring-warm-200/70">
            {initials(student.name)}
          </span>
          <h1 className="font-display text-4xl text-ink">{name}</h1>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          icon={BookOpen}
          label={t("stats.courses")}
          value={student.courses.length}
        />
        <Stat
          icon={Gauge}
          label={t("stats.avgProgress")}
          value={`${avgProgress}%`}
        />
        <Stat
          icon={Trophy}
          label={t("stats.avgScore")}
          value={student.avgScore == null ? "—" : `${student.avgScore}%`}
          hint={t("stats.attempts", { count: student.quizzes.length })}
        />
        <Stat
          icon={Award}
          label={t("stats.certificates")}
          value={activeCerts.length}
        />
      </div>

      <Section title={t("coursesTitle")}>
        <ul>
          {student.courses.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-4 border-t border-border/60 px-5 py-4 first:border-t-0"
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={`/dashboard/courses/${c.id}/students`}
                  className="block truncate text-base font-semibold text-ink hover:underline"
                >
                  {c.title}
                </Link>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {t("enrolledOn", { date: formatDate(c.enrolledAt, locale) })}{" "}
                  ·{" "}
                  {t("materials", {
                    done: c.completedMaterials,
                    total: c.materialCount,
                  })}
                </p>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-52">
                <span className="w-10 text-end font-display text-xs text-ink tabular-nums">
                  {c.progressPercent}%
                </span>
                <div
                  role="progressbar"
                  aria-valuenow={c.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t("progressOf", { name: c.title })}
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-warm-100"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f09f42] to-[#d56f15]"
                    style={{ width: `${c.progressPercent}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("certificatesTitle")}>
        {student.certificates.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-muted">
            {t("noCertificates")}
          </p>
        ) : (
          <ul>
            {student.certificates.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center gap-3 border-t border-border/60 px-5 py-4 first:border-t-0"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800">
                  <Award className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {c.courseTitle}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {t("issuedOn", { date: formatDate(c.issuedAt, locale) })}
                  </p>
                </div>
                <span
                  className={cx(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    c.status === "revoked"
                      ? "bg-danger/10 text-danger"
                      : "bg-primary-soft text-primary",
                  )}
                >
                  {c.status === "revoked" ? t("revoked") : t("valid")}
                </span>
                <Link
                  href={`/certificates/${c.code}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-warm-800 hover:underline"
                >
                  {t("view")}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("quizzesTitle")}>
        {student.quizzes.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-muted">
            {t("noQuizzes")}
          </p>
        ) : (
          <ul>
            {student.quizzes.map((q) => (
              <li
                key={q.id}
                className="flex items-center gap-3 border-t border-border/60 px-5 py-4 first:border-t-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {q.quizTitle}
                  </p>
                  <p className="truncate text-[11px] text-ink-muted">
                    {q.courseTitle} · {formatDate(q.submittedAt, locale)}
                  </p>
                </div>
                <span className="font-display text-xl text-ink tabular-nums">
                  {q.score}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="text-center text-xs text-ink-muted">{t("surveyNote")}</p>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised">
        {children}
      </div>
    </section>
  );
}

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <div className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-50 text-warm-800">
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
