"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Award,
  Building2,
  CheckCircle2,
  Circle,
  FileText,
  GraduationCap,
  Plus,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { CreateAcademyCard } from "@/components/courses/academy-cards";
import { StatusBadge } from "@/components/courses/status-badge";
import { Price } from "@/components/courses/price";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  formatDate,
} from "@/components/courses/ui";

export function InstructorOverview({ name, overview }) {
  const t = useTranslations("Overview");
  const locale = useLocale();

  if (!overview || overview.totals.academies === 0) {
    return (
      <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
        <Header t={t} name={name} academyName="" />
        <div className="mt-6">
          <CreateAcademyCard />
        </div>
      </div>
    );
  }

  const { academy, totals } = overview;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Header t={t} name={name} academyName={academy?.name ?? ""} />
        <Link href="/dashboard/courses/new" className={btnPrimary}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("create")}
        </Link>
      </div>

      {academy ? <AcademyCard t={t} academy={academy} totals={totals} /> : null}

      <ChecklistCard t={t} checklist={overview.checklist} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Wallet}
          value={
            <Price
              price={overview.revenueEstimate}
              locale={locale}
              freeLabel="0"
            />
          }
          label={t("stats.revenue")}
          hint={t("stats.revenueHint")}
        />
        <StatTile
          icon={UserPlus}
          value={overview.newStudentsThisMonth}
          label={t("stats.newStudents")}
          hint={t("stats.newStudentsHint")}
        />
        <StatTile
          icon={Users}
          value={totals.enrollments}
          label={t("stats.enrolled")}
          hint={t("stats.enrolledHint")}
        />
        <StatTile
          icon={GraduationCap}
          value={totals.courses}
          label={t("stats.courses")}
          hint={t("stats.coursesHint", {
            published: totals.published,
            draft: totals.draft,
          })}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <CourseStatusCard t={t} totals={totals} />
        <TrendCard t={t} trend={overview.enrollmentTrend} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricTile
          icon={GraduationCap}
          value={overview.uniqueStudents}
          label={t("metrics.uniqueStudents")}
          hint={t("metrics.uniqueStudentsHint")}
        />
        <MetricTile
          icon={Award}
          value={
            overview.avgQuizScore == null ? "—" : `${overview.avgQuizScore}%`
          }
          label={t("metrics.avgQuizScore")}
          hint={
            overview.avgQuizScore == null ? t("metrics.avgQuizScoreHint") : ""
          }
        />
        <MetricTile
          icon={CheckCircle2}
          value={`${overview.materialsCompletionPercent}%`}
          label={t("metrics.materialsCompletion")}
          hint={t("metrics.materialsOutOf", { count: totals.materials })}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <QuizPerformanceCard t={t} quizLeaders={overview.quizLeaders} />
        <TopCoursesCard t={t} topCourses={overview.topCourses} />
      </div>

      <RecentEnrollmentsCard
        t={t}
        locale={locale}
        recentEnrollments={overview.recentEnrollments}
      />
    </div>
  );
}

function Header({ t, name, academyName }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">
        {academyName
          ? t("titleWithAcademy", { name: academyName })
          : t("title")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">
        {name ? t("greeting", { name }) : t("subtitle")}
      </p>
    </div>
  );
}

function AcademyCard({ t, academy, totals }) {
  const status = academy.maintenance
    ? "maintenance"
    : academy.visible
      ? "active"
      : "hidden";
  const statusStyles = {
    active: "bg-success/15 text-success",
    hidden: "bg-paper-sunken text-ink-soft",
    maintenance: "bg-warning/15 text-warning",
  };

  return (
    <div className={card}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[15px] font-semibold text-ink">
                {academy.name}
              </h2>
              <span
                className={cx(
                  "rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
                  statusStyles[status],
                )}
              >
                {t(`academy.status.${status}`)}
              </span>
            </div>
            {academy.description ? (
              <p className="mt-1 line-clamp-2 max-w-md text-[13px] text-ink-soft">
                {academy.description}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                {t("academy.courses", { count: totals.courses })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {t("academy.students", { count: totals.enrollments })}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link href="/dashboard/courses" className={btnSecondary}>
            {t("academy.manage")}
          </Link>
          <button
            type="button"
            disabled
            className={cx(btnSecondary, "gap-1.5")}
            title={t("academy.soon")}
          >
            {t("academy.upgrade")}
            <span className="rounded-full bg-paper-sunken px-1.5 py-0.5 text-[10px] font-medium text-ink-faint">
              {t("academy.soon")}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ChecklistCard({ t, checklist }) {
  const pending = checklist.items.filter((i) => !i.done);

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">
          {t("checklist.title")}
        </h2>
        <span className="text-[13px] font-medium text-ink-soft">
          {checklist.done}/{checklist.total}
        </span>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-paper-sunken">
        <div
          className="h-full rounded-full bg-success transition-all"
          style={{ width: `${checklist.percent}%` }}
        />
      </div>
      <p className="mt-1.5 text-[12px] text-ink-muted">
        {t("checklist.percentComplete", { percent: checklist.percent })}
      </p>

      {pending.length === 0 ? (
        <p className="mt-4 text-[13px] font-medium text-success">
          {t("checklist.allDone")}
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {pending.map((item) => (
            <li
              key={item.key}
              className="flex items-start gap-3 rounded-xl bg-paper-sunken p-3"
            >
              <Circle
                className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-ink">
                  {t(`checklist.items.${item.key}.title`)}
                </p>
                <p className="text-[12px] text-ink-muted">
                  {t(`checklist.items.${item.key}.body`)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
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
          <p className="truncate text-[13px] text-ink-soft">{label}</p>
        </div>
      </div>
      {hint ? <p className="mt-2 text-[12px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function MetricTile({ icon: Icon, value, label, hint }) {
  return (
    <div className={cx(card, "flex items-center gap-3")}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-warm-soft text-warm-600">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-semibold text-ink tabular-nums">{value}</p>
        <p className="truncate text-[13px] text-ink-soft">{label}</p>
        {hint ? (
          <p className="truncate text-[12px] text-ink-muted">{hint}</p>
        ) : null}
      </div>
    </div>
  );
}

function CourseStatusCard({ t, totals }) {
  const hasData = totals.courses > 0;
  const publishedPct = hasData
    ? Math.round((totals.published / totals.courses) * 100)
    : 0;

  return (
    <div className={card}>
      <h2 className="text-[15px] font-semibold text-ink">
        {t("courseStatus.title")}
      </h2>
      <p className="text-[12px] text-ink-muted">{t("courseStatus.subtitle")}</p>

      <div className="mt-4 flex items-center gap-5">
        <div
          className="relative h-28 w-28 shrink-0 rounded-full"
          style={
            hasData
              ? {
                  background: `conic-gradient(hsl(var(--success)) 0% ${publishedPct}%, hsl(var(--warm-200)) ${publishedPct}% 100%)`,
                }
              : { background: "hsl(var(--paper-sunken))" }
          }
        >
          <div className="absolute inset-3 flex items-center justify-center rounded-full bg-paper-raised text-center">
            {hasData ? (
              <span className="text-lg font-semibold text-ink tabular-nums">
                {publishedPct}%
              </span>
            ) : (
              <span className="px-2 text-[11px] text-ink-muted">
                {t("courseStatus.empty")}
              </span>
            )}
          </div>
        </div>

        <ul className="space-y-2 text-[13px] text-ink-soft">
          <li className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full bg-success"
              aria-hidden="true"
            />
            {t("courseStatus.published")} · {totals.published}
          </li>
          <li className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full bg-warm-300"
              aria-hidden="true"
            />
            {t("courseStatus.draft")} · {totals.draft}
          </li>
          <li className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full bg-ink-faint"
              aria-hidden="true"
            />
            {t("courseStatus.archived")} · {totals.archived}
          </li>
        </ul>
      </div>
    </div>
  );
}

function TrendCard({ t, trend }) {
  const max = Math.max(1, ...trend.days.map((d) => d.count));
  const width = 280;
  const height = 72;
  const stepX = width / Math.max(1, trend.days.length - 1);
  const points = trend.days
    .map((d, i) => `${i * stepX},${height - (d.count / max) * height}`)
    .join(" ");

  const midpoint = Math.floor(trend.days.length / 2);
  const prevWeek = trend.days
    .slice(Math.max(0, midpoint - 7), midpoint)
    .reduce((s, d) => s + d.count, 0);
  const growthPct =
    prevWeek === 0
      ? trend.thisWeek > 0
        ? 100
        : 0
      : Math.round(((trend.thisWeek - prevWeek) / prevWeek) * 100);

  return (
    <div className={card}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">
            {t("trend.title")}
          </h2>
          <p className="text-[12px] text-ink-muted">{t("trend.last30")}</p>
        </div>
        <span
          className={cx(
            "rounded-full px-2 py-0.5 text-[12px] font-semibold",
            growthPct >= 0
              ? "bg-success/15 text-success"
              : "bg-danger/15 text-danger",
          )}
        >
          {growthPct >= 0 ? "+" : ""}
          {growthPct}%
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-4 h-20 w-full"
        preserveAspectRatio="none"
      >
        <polyline
          points={points}
          fill="none"
          stroke="hsl(var(--success))"
          strokeWidth="2.5"
        />
      </svg>

      <p className="mt-1 text-[12px] text-ink-muted">
        {t("trend.thisWeek", { count: trend.thisWeek })}
      </p>
    </div>
  );
}

function EmptyState({ icon: Icon, title, body }) {
  return (
    <div className="flex flex-col items-center rounded-2xl bg-paper-sunken px-4 py-8 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-paper-raised text-ink-faint">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-3 text-[13px] font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-xs text-[12px] text-ink-muted">{body}</p>
    </div>
  );
}

function QuizPerformanceCard({ t, quizLeaders }) {
  return (
    <div className={card}>
      <h2 className="text-[15px] font-semibold text-ink">
        {t("quizPerformance.title")}
      </h2>
      <p className="text-[12px] text-ink-muted">
        {t("quizPerformance.subtitle")}
      </p>

      <div className="mt-4">
        {quizLeaders.length === 0 ? (
          <EmptyState
            icon={Award}
            title={t("quizPerformance.emptyTitle")}
            body={t("quizPerformance.emptyBody")}
          />
        ) : (
          <ul className="space-y-2">
            {quizLeaders.map((q, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-3 rounded-xl bg-paper-sunken px-3 py-2.5"
              >
                <span className="truncate text-[13px] font-medium text-ink">
                  {q.title}
                </span>
                <span className="shrink-0 text-[13px] font-semibold text-ink-soft">
                  {q.avgScore}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function TopCoursesCard({ t, topCourses }) {
  return (
    <div className={card}>
      <h2 className="text-[15px] font-semibold text-ink">
        {t("topCourses.title")}
      </h2>
      <p className="text-[12px] text-ink-muted">{t("topCourses.subtitle")}</p>

      <div className="mt-4">
        {topCourses.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={t("topCourses.emptyTitle")}
            body={t("topCourses.emptyBody")}
          />
        ) : (
          <ul className="space-y-2">
            {topCourses.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-paper-sunken px-3 py-2.5"
              >
                <span className="truncate text-[13px] font-medium text-ink">
                  {c.title}
                </span>
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function RecentEnrollmentsCard({ t, locale, recentEnrollments }) {
  return (
    <div className={card}>
      <h2 className="text-[15px] font-semibold text-ink">
        {t("recentEnrollments.title")}
      </h2>
      <p className="text-[12px] text-ink-muted">
        {t("recentEnrollments.subtitle")}
      </p>

      <div className="mt-4">
        {recentEnrollments.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title={t("recentEnrollments.emptyTitle")}
            body={t("recentEnrollments.emptyBody")}
          />
        ) : (
          <ul className="divide-y divide-border">
            {recentEnrollments.map((e) => (
              <li
                key={e.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">
                    {e.studentName}
                  </p>
                  <p className="truncate text-[12px] text-ink-muted">
                    {e.courseTitle}
                  </p>
                </div>
                <span className="shrink-0 text-[12px] text-ink-muted">
                  {formatDate(e.enrolledAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
