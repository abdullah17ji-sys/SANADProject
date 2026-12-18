"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Archive, CheckCircle2, GraduationCap, Pencil } from "lucide-react";
import { Avatar } from "@/components/profile/avatar";
import { CourseTileArt } from "@/components/courses/course-tile";
import { formatDate } from "@/components/courses/ui";
import { StudentBand } from "@/components/dashboard/student-band";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { ProgressBar } from "@/components/ui/progress";
import { SectionHead } from "@/components/ui/section-head";
import { StatsRow } from "@/components/ui/stats-row";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";
import {
  LEARNING_FILTERS,
  courseHref,
  filterCourses,
  learningSummary,
} from "@/lib/dashboard/student-home";

/** My learning (60:2 / 60:132, full list): profile band, stats, every course. */
export function LearningView({ profile, dashboard }) {
  const t = useTranslations("Learning");
  const locale = useLocale();
  const [filter, setFilter] = useState("all");
  const { academy, stats, courses } = dashboard;
  const onAcademySite = Boolean(academy);
  const summary = learningSummary(courses);
  const shown = filterCourses(courses, filter);

  return (
    <div className="w-full">
      <StudentBand>
        <ProfileHeader
          t={t}
          locale={locale}
          profile={profile}
          academy={academy}
        />
      </StudentBand>

      <div className="mx-auto w-full max-w-7xl space-y-12 p-4 sm:p-8">
        {courses.length === 0 ? (
          <EmptyCard
            as="h2"
            icon={GraduationCap}
            title={t("learning.emptyTitle")}
            body={t("learning.emptyBody")}
            action={
              <Button kind="green" href="/dashboard/explore">
                {t("nav.explore")}
              </Button>
            }
          />
        ) : (
          <>
            <StatsRow
              items={[
                {
                  key: "overall",
                  value: `${summary.overallPercent}%`,
                  label: t("learning.overallTitle"),
                  hint:
                    summary.materialsTotal === 0
                      ? t("learning.noMaterials")
                      : t("learning.materials", {
                          done: summary.materialsDone,
                          total: summary.materialsTotal,
                        }),
                },
                {
                  key: "enrolled",
                  value: stats.enrolled,
                  label: t("learning.stats.enrolled"),
                  hint: `${t("learning.stats.inProgress")}: ${stats.inProgress}`,
                },
                {
                  key: "completed",
                  value: stats.completed,
                  label: t("learning.stats.completed"),
                },
                {
                  key: "certificates",
                  value: stats.certificates,
                  label: t("learning.stats.certificates"),
                },
                {
                  key: "quiz",
                  value:
                    stats.avgQuizScore == null ? "-" : `${stats.avgQuizScore}%`,
                  label: t("learning.stats.avgQuizScore"),
                },
              ]}
            />

            <section className="space-y-6">
              <SectionHead title={t("learning.coursesTitle")} />
              <div className="flex flex-wrap gap-2">
                {LEARNING_FILTERS.map((key) => (
                  <Pill
                    key={key}
                    active={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {t(`learning.filters.${key}`)}
                  </Pill>
                ))}
              </div>

              {shown.length === 0 ? (
                <EmptyCard title={t("learning.filterEmpty")} />
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {shown.map((c, i) => (
                    <CourseCard
                      key={c.id}
                      t={t}
                      locale={locale}
                      course={c}
                      index={i}
                      onAcademySite={onAcademySite}
                    />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function ProfileHeader({ t, locale, profile, academy }) {
  const meta = [
    academy?.name,
    profile.memberSince
      ? t("learning.memberSince", {
          date: formatDate(profile.memberSince, locale),
        })
      : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-center gap-5">
        <Avatar
          url={profile.photoUrl}
          name={profile.name}
          className="h-20 w-20 text-2xl"
        />
        <div className="min-w-0">
          <h1
            dir="auto"
            className="font-display text-4xl leading-tight break-words text-white sm:text-6xl"
          >
            {profile.name || t("learning.title")}
          </h1>
          {meta.length ? (
            <p className="mt-2 text-base text-on-green">
              <bdi>{meta.join(" - ")}</bdi>
            </p>
          ) : null}
        </div>
      </div>
      <Button
        kind="outline"
        surface="green"
        href="/dashboard/settings/profile"
        className="shrink-0"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        {t("learning.editProfile")}
      </Button>
    </div>
  );
}

function CourseCard({ t, locale, course: c, index, onAcademySite }) {
  const meta = [onAcademySite ? null : c.academyName, c.category].filter(
    Boolean,
  );
  return (
    <li className="relative flex flex-col overflow-hidden rounded-3xl border border-border bg-paper-raised">
      <CourseTileArt course={c} index={index} className="h-32">
        {c.completed || c.archived ? (
          <span className="flex flex-wrap gap-2">
            {c.completed ? (
              <Tag tone="light">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {t("learning.completedBadge")}
              </Tag>
            ) : null}
            {c.archived ? (
              <Tag tone="light">
                <Archive className="h-4 w-4" aria-hidden="true" />
                {t("badges.archived")}
              </Tag>
            ) : null}
          </span>
        ) : null}
      </CourseTileArt>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div>
          {meta.length ? (
            <p dir="auto" className="truncate text-sm text-ink-muted">
              {meta.join(" - ")}
            </p>
          ) : null}
          <h3 dir="auto" className="text-lg font-bold break-words text-ink">
            {/* The whole card is the link (stretched over it). */}
            <Link
              href={courseHref(c.id, { onAcademySite })}
              className="underline-offset-4 after:absolute after:inset-0 after:rounded-3xl hover:underline"
            >
              {c.title}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-ink-soft">
            {t("learning.joined", { date: formatDate(c.enrolledAt, locale) })}
          </p>
        </div>
        <div className="mt-auto">
          <ProgressBar
            percent={c.progressPercent}
            label={t("learning.progressOf", { title: c.title })}
          />
          <p className="mt-2 text-sm text-ink-soft tabular-nums">
            {c.progressPercent}% -{" "}
            {c.materialsTotal === 0
              ? t("learning.noMaterials")
              : t("learning.materials", {
                  done: c.materialsDone,
                  total: c.materialsTotal,
                })}
          </p>
        </div>
      </div>
    </li>
  );
}
