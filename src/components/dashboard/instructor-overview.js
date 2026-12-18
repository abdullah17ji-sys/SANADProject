"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Award, CheckCircle2, Circle, Plus, UserPlus } from "lucide-react";
import { CreateAcademyCard } from "@/components/courses/academy-cards";
import { StatusBadge } from "@/components/courses/status-badge";
import { Price } from "@/components/courses/price";
import { CourseTileArt } from "@/components/courses/course-tile";
import { formatDate } from "@/components/courses/ui";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress";
import { SectionHead } from "@/components/ui/section-head";
import { StatsRow } from "@/components/ui/stats-row";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";
import { initials } from "@/lib/profiles/photo";

const ACADEMY_TONES = {
  active: "green",
  hidden: "neutral",
  maintenance: "gold",
};

/** Instructor home (Figma 57:2 / 57:312). */
export function InstructorOverview({ name, overview }) {
  const t = useTranslations("Overview");
  const locale = useLocale();

  if (!overview || overview.totals.academies === 0) {
    return (
      <div className="w-full space-y-8 p-4 sm:p-8">
        <Header t={t} name={name} />
        <CreateAcademyCard />
      </div>
    );
  }

  const { academy, totals } = overview;
  const courses = (overview.recentCourses ?? []).slice(0, 3);

  return (
    <div className="w-full space-y-12 p-4 sm:p-8">
      <div className="space-y-8">
        <Header
          t={t}
          name={name}
          academy={academy}
          totals={totals}
          students={overview.uniqueStudents}
        />
        <StatsRow
          items={[
            {
              key: "revenue",
              value: (
                <Price
                  price={overview.revenueEstimate}
                  locale={locale}
                  freeLabel="0"
                />
              ),
              label: t("stats.revenue"),
              hint: t("stats.revenueHint"),
            },
            {
              key: "enrolled",
              value: overview.uniqueStudents,
              label: t("stats.enrolled"),
              hint: t("stats.enrollmentsHint", { count: totals.enrollments }),
            },
            {
              key: "quiz",
              value:
                overview.avgQuizScore == null
                  ? "-"
                  : `${overview.avgQuizScore}%`,
              label: t("metrics.avgQuizScore"),
              hint:
                overview.avgQuizScore == null
                  ? t("metrics.avgQuizScoreHint")
                  : null,
            },
            {
              key: "materials",
              value: `${overview.materialsCompletionPercent}%`,
              label: t("metrics.materialsCompletion"),
              hint: t("metrics.materialsOutOf", { count: totals.materials }),
            },
          ]}
        />
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Checklist t={t} checklist={overview.checklist} />
        <TrendCard
          t={t}
          trend={overview.enrollmentTrend}
          newStudents={overview.newStudentsThisMonth}
        />
      </div>

      <section className="space-y-6">
        <SectionHead
          title={t("stats.courses")}
          meta={t("stats.coursesHint", {
            published: totals.published,
            draft: totals.draft,
          })}
          link={{ href: "/dashboard/courses", label: t("allCourses") }}
        />
        {courses.length === 0 ? (
          <EmptyCard
            icon={Plus}
            title={t("checklist.items.createCourse.title")}
            body={t("checklist.items.createCourse.body")}
            action={
              <Button kind="green" href="/dashboard/courses/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("checklist.items.createCourse.title")}
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {courses.map((c, i) => (
              <CourseCard key={c.id} course={c} index={i} locale={locale} />
            ))}
          </ul>
        )}
      </section>

      <div className="grid items-start gap-12 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <QuizPerformance t={t} quizLeaders={overview.quizLeaders} />
        <RecentEnrollments
          t={t}
          locale={locale}
          recentEnrollments={overview.recentEnrollments}
        />
      </div>
    </div>
  );
}

function Header({ t, name, academy, totals, students }) {
  const status = academy
    ? academy.maintenance
      ? "maintenance"
      : academy.visible
        ? "active"
        : "hidden"
    : null;

  return (
    <header className="flex flex-wrap items-end justify-between gap-6 border-b-[3px] border-ink pb-6">
      <div className="min-w-0">
        <h1 className="font-display text-4xl text-ink sm:text-6xl">
          {name ? t("greeting", { name }) : t("title")}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-base text-ink-soft">
          <p>
            {academy?.name ? (
              <bdi>{t("titleWithAcademy", { name: academy.name })}</bdi>
            ) : (
              t("subtitle")
            )}
          </p>
          {status ? (
            <Tag tone={ACADEMY_TONES[status]}>
              {t(`academy.status.${status}`)}
            </Tag>
          ) : null}
          {totals ? (
            <p className="text-sm text-ink-muted">
              {t("academy.courses", { count: totals.courses })} -{" "}
              {t("academy.students", { count: students })}
            </p>
          ) : null}
        </div>
      </div>
      {academy ? (
        <Button kind="outline" href="/dashboard/courses">
          {t("academy.manage")}
        </Button>
      ) : null}
    </header>
  );
}

function Checklist({ t, checklist }) {
  const pending = checklist.items.filter((i) => !i.done);

  return (
    <section className="space-y-4">
      <SectionHead
        title={t("checklist.title")}
        meta={t("checklist.percentComplete", { percent: checklist.percent })}
      />
      <ProgressBar
        percent={checklist.percent}
        label={t("checklist.percentComplete", { percent: checklist.percent })}
      />
      {pending.length === 0 ? (
        <p className="flex items-center gap-2 text-base font-bold text-success">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          {t("checklist.allDone")}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {pending.map((item) => (
            <li key={item.key} className="flex items-start gap-4 py-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warm-50 text-gold-text">
                <Circle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink">
                  {t(`checklist.items.${item.key}.title`)}
                </h3>
                <p className="text-sm text-ink-soft">
                  {t(`checklist.items.${item.key}.body`)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Dark card: new students this month and the 30-day enrolment line. */
function TrendCard({ t, trend, newStudents }) {
  const max = Math.max(1, ...trend.days.map((d) => d.count));
  const width = 280;
  const height = 72;
  const stepX = width / Math.max(1, trend.days.length - 1);
  const points = trend.days
    .map((d, i) => `${i * stepX},${height - (d.count / max) * height}`)
    .join(" ");

  return (
    <section
      data-surface="dark"
      aria-labelledby="trend-heading"
      className="rounded-3xl bg-surface-dark p-6 text-white"
    >
      <h2
        id="trend-heading"
        className="flex items-center gap-2 text-sm font-bold text-warm"
      >
        <span className="h-2 w-2 rounded-full bg-warm" aria-hidden="true" />
        {t("trend.title")}
      </h2>
      <p className="mt-4 text-6xl font-light tabular-nums rtl:font-normal">
        {newStudents}
      </p>
      <p className="mt-1 text-base font-bold">{t("stats.newStudents")}</p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-6 h-16 w-full text-on-green rtl:-scale-x-100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <p className="mt-3 text-sm text-on-green">
        {t("trend.last30")} - {t("trend.thisWeek", { count: trend.thisWeek })}
      </p>
    </section>
  );
}

function CourseCard({ course, index, locale }) {
  const tc = useTranslations("Courses");
  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-border bg-paper-raised">
      <CourseTileArt course={course} index={index} className="h-32">
        <StatusBadge status={course.status} tone="light" className="w-fit" />
      </CourseTileArt>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div>
          <h3 dir="auto" className="text-lg font-bold break-words text-ink">
            <Link
              href={`/dashboard/courses/${course.id}`}
              className="underline-offset-4 hover:underline"
            >
              {course.title}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-ink-soft">
            <Price
              price={course.price}
              locale={locale}
              freeLabel={tc("list.free")}
            />
          </p>
        </div>
        <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
          <span>{tc("list.students", { count: course.studentCount })}</span>
          <span>{tc("list.materials", { count: course.materialCount })}</span>
        </p>
      </div>
    </li>
  );
}

function QuizPerformance({ t, quizLeaders }) {
  return (
    <section className="space-y-4">
      <SectionHead
        title={t("quizPerformance.title")}
        meta={t("quizPerformance.subtitle")}
      />
      {quizLeaders.length === 0 ? (
        <EmptyCard
          icon={Award}
          title={t("quizPerformance.emptyTitle")}
          body={t("quizPerformance.emptyBody")}
        />
      ) : (
        <ul className="divide-y divide-border">
          {quizLeaders.map((q, i) => (
            <li key={i} className="flex items-center gap-4 py-4">
              <div className="min-w-0 flex-1">
                <h3
                  dir="auto"
                  className="truncate text-base font-bold text-ink"
                >
                  {q.title}
                </h3>
                <ProgressBar
                  percent={q.avgScore}
                  label={q.title}
                  className="mt-2"
                />
              </div>
              <span className="shrink-0 text-3xl font-light text-ink tabular-nums rtl:font-normal">
                {q.avgScore}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RecentEnrollments({ t, locale, recentEnrollments }) {
  return (
    <section className="space-y-4">
      <SectionHead
        title={t("recentEnrollments.title")}
        link={{ href: "/dashboard/students", label: t("allStudents") }}
      />
      {recentEnrollments.length === 0 ? (
        <EmptyCard
          icon={UserPlus}
          title={t("recentEnrollments.emptyTitle")}
          body={t("recentEnrollments.emptyBody")}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {recentEnrollments.map((e) => (
            <li
              key={e.id}
              className="rounded-2xl border border-border bg-paper-raised p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-bold text-primary"
                >
                  {initials(e.studentName)}
                </span>
                <span className="text-sm text-ink-muted">
                  {formatDate(e.enrolledAt, locale)}
                </span>
              </div>
              <h3
                dir="auto"
                className="mt-3 truncate text-base font-bold text-ink"
              >
                {e.studentName}
              </h3>
              <p dir="auto" className="truncate text-sm text-ink-soft">
                {e.courseTitle}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
