"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Archive,
  Award,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Pencil,
  Target,
} from "lucide-react";
import { Avatar } from "@/components/profile/avatar";
import { ProgressBar } from "@/components/courses/progress-bar";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  formatDate,
} from "@/components/courses/ui";
import {
  LEARNING_FILTERS,
  courseHref,
  filterCourses,
  learningSummary,
} from "@/lib/dashboard/student-home";

export function LearningView({ profile, dashboard }) {
  const t = useTranslations("Learning");
  const locale = useLocale();
  const [filter, setFilter] = useState("all");
  const { academy, stats, courses } = dashboard;
  const onAcademySite = Boolean(academy);
  const summary = learningSummary(courses);
  const shown = filterCourses(courses, filter);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-8">
      <ProfileCard
        t={t}
        locale={locale}
        profile={profile}
        academy={academy}
      />

      {courses.length === 0 ? (
        <div
          className={cx(card, "flex flex-col items-center py-12 text-center")}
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
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            <div className={cx(card, "lg:col-span-1")}>
              <h2 className="text-[15px] font-semibold text-ink">
                {t("learning.overallTitle")}
              </h2>
              <p className="text-[12px] text-ink-muted">
                {t("learning.overallBody")}
              </p>
              <p className="mt-4 text-4xl font-semibold text-ink tabular-nums">
                {summary.overallPercent}%
              </p>
              <ProgressBar
                percent={summary.overallPercent}
                label={t("learning.overallTitle")}
                className="mt-3"
              />
              <p className="mt-2 text-[12px] text-ink-muted">
                {summary.materialsTotal === 0
                  ? t("learning.noMaterials")
                  : t("learning.materials", {
                      done: summary.materialsDone,
                      total: summary.materialsTotal,
                    })}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:col-span-2">
              <StatTile
                icon={BookOpen}
                value={stats.enrolled}
                label={t("learning.stats.enrolled")}
                hint={`${t("learning.stats.inProgress")}: ${stats.inProgress}`}
              />
              <StatTile
                icon={CheckCircle2}
                value={stats.completed}
                label={t("learning.stats.completed")}
              />
              <StatTile
                icon={Award}
                value={stats.certificates}
                label={t("learning.stats.certificates")}
              />
              <StatTile
                icon={Target}
                value={
                  stats.avgQuizScore == null ? "—" : `${stats.avgQuizScore}%`
                }
                label={t("learning.stats.avgQuizScore")}
              />
            </div>
          </div>

          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-ink">
                {t("learning.coursesTitle")}
              </h2>
              <div
                role="tablist"
                className="inline-flex rounded-xl bg-paper-sunken p-1"
              >
                {LEARNING_FILTERS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    onClick={() => setFilter(key)}
                    className={cx(
                      "rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                      filter === key
                        ? "bg-paper-raised text-ink shadow-soft"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {t(`learning.filters.${key}`)}
                  </button>
                ))}
              </div>
            </div>

            {shown.length === 0 ? (
              <p className="mt-6 rounded-2xl bg-paper-sunken px-4 py-8 text-center text-[13px] text-ink-muted">
                {t("learning.filterEmpty")}
              </p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {shown.map((c) => (
                  <li key={c.id}>
                    <CourseCard
                      t={t}
                      locale={locale}
                      course={c}
                      onAcademySite={onAcademySite}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function ProfileCard({ t, locale, profile, academy }) {
  return (
    <div
      className={cx(
        card,
        "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between",
      )}
    >
      <div className="flex min-w-0 items-center gap-4">
        <Avatar
          url={profile.photoUrl}
          name={profile.name}
          className="h-16 w-16 text-xl"
        />
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words text-ink">
            {profile.name || t("learning.title")}
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            {[
              academy?.name,
              profile.memberSince
                ? t("learning.memberSince", {
                    date: formatDate(profile.memberSince, locale),
                  })
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/settings/profile"
        className={cx(btnSecondary, "shrink-0")}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        {t("learning.editProfile")}
      </Link>
    </div>
  );
}

function StatTile({ icon: Icon, value, label, hint }) {
  return (
    <div className={card}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-2xl font-semibold text-ink tabular-nums">
            {value}
          </p>
          <p className="text-[13px] leading-snug text-ink-soft">{label}</p>
        </div>
      </div>
      {hint ? <p className="mt-2 text-[12px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function CourseCard({ t, locale, course: c, onAcademySite }) {
  return (
    <Link
      href={courseHref(c.id, { onAcademySite })}
      className="block h-full rounded-2xl border border-border bg-paper-raised p-4 transition-colors hover:border-primary/40"
    >
      <p className="truncate text-[12px] font-medium text-ink-muted">
        {[onAcademySite ? null : c.academyName, c.category]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <h3 className="mt-1 text-[15px] font-semibold break-words text-ink">
        {c.title}
      </h3>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
        <span>
          {t("learning.joined", { date: formatDate(c.enrolledAt, locale) })}
        </span>
        {c.completed ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 font-semibold text-success">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            {t("learning.completedBadge")}
          </span>
        ) : null}
        {c.archived ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 font-semibold text-warning">
            <Archive className="h-3 w-3" aria-hidden="true" />
            {t("badges.archived")}
          </span>
        ) : null}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <ProgressBar
          percent={c.progressPercent}
          label={t("learning.progressOf", { title: c.title })}
          className="flex-1"
        />
        <span className="w-10 text-end text-xs font-semibold text-ink-soft tabular-nums">
          {c.progressPercent}%
        </span>
      </div>
      <p className="mt-1.5 text-[12px] text-ink-muted">
        {c.materialsTotal === 0
          ? t("learning.noMaterials")
          : t("learning.materials", {
              done: c.materialsDone,
              total: c.materialsTotal,
            })}
      </p>
    </Link>
  );
}
