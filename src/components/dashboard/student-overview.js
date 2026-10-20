"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Compass,
  GraduationCap,
  ListChecks,
  RotateCcw,
  ShieldAlert,
  Sparkles,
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
  LIMITS,
  continueCourses,
  courseHref,
  todoHref,
} from "@/lib/dashboard/student-home";

const TODO_ICONS = {
  certificate_ready: Award,
  quiz_retry: RotateCcw,
  quiz_new: ListChecks,
  survey: ClipboardList,
};

export function StudentOverview({ name, photoUrl, dashboard }) {
  const t = useTranslations("StudentHome");
  const locale = useLocale();
  const { academy, stats, courses, todo, certificates } = dashboard;
  const onAcademySite = Boolean(academy);

  if (stats.enrolled === 0) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
        <Header t={t} name={name} photoUrl={photoUrl} academy={academy} />
        <div
          className={cx(card, "flex flex-col items-center py-12 text-center")}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-ink">
            {t("empty.title")}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-ink-soft">
            {academy
              ? t("empty.bodyAcademy", { academy: academy.name })
              : t("empty.body")}
          </p>
          <Link href="/dashboard/explore" className={cx(btnPrimary, "mt-5")}>
            {t("empty.cta")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      <Header t={t} name={name} photoUrl={photoUrl} academy={academy} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={BookOpen}
          value={stats.enrolled}
          label={t("stats.enrolled")}
          hint={t("stats.inProgress", { count: stats.inProgress })}
        />
        <StatTile
          icon={CheckCircle2}
          value={stats.completed}
          label={t("stats.completed")}
          hint={t("stats.completedHint")}
        />
        <StatTile
          icon={Award}
          value={stats.certificates}
          label={t("stats.certificates")}
          hint={t("stats.certificatesHint")}
        />
        <StatTile
          icon={Target}
          value={stats.avgQuizScore == null ? "—" : `${stats.avgQuizScore}%`}
          label={t("stats.avgQuizScore")}
          hint={
            stats.avgQuizScore == null
              ? t("stats.avgQuizScoreEmpty")
              : t("stats.avgQuizScoreHint")
          }
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <ContinueCard
          t={t}
          courses={courses}
          onAcademySite={onAcademySite}
          className="lg:col-span-2"
        />
        <TodoCard t={t} todo={todo} onAcademySite={onAcademySite} />
      </div>

      <CertificatesCard
        t={t}
        locale={locale}
        certificates={certificates}
        total={stats.certificates}
      />
    </div>
  );
}

function Header({ t, name, photoUrl, academy }) {
  return (
    <div className="flex items-center gap-4">
      <Avatar url={photoUrl} name={name} className="h-14 w-14 text-lg" />
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words text-ink">
          {name ? t("greeting", { name }) : t("greetingNoName")}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          {academy
            ? t("subtitleAcademy", { academy: academy.name })
            : t("subtitle")}
        </p>
      </div>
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

function CardHeader({ title, subtitle, href, linkLabel }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {subtitle ? (
          <p className="text-[12px] text-ink-muted">{subtitle}</p>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary hover:underline"
        >
          {linkLabel}
          <ArrowRight
            className="h-3.5 w-3.5 rtl:rotate-180"
            aria-hidden="true"
          />
        </Link>
      ) : null}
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

function ContinueCard({ t, courses, onAcademySite, className }) {
  const items = continueCourses(courses);

  return (
    <div className={cx(card, className)}>
      <CardHeader
        title={t("continue.title")}
        subtitle={t("continue.subtitle")}
        href="/dashboard/learning"
        linkLabel={t("continue.all")}
      />

      <div className="mt-4">
        {items.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={t("continue.doneTitle")}
            body={t("continue.doneBody")}
          />
        ) : (
          <ul className="space-y-2.5">
            {items.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-3 rounded-2xl bg-paper-sunken p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  {c.academyName && !onAcademySite ? (
                    <p className="truncate text-[12px] font-medium text-ink-muted">
                      {c.academyName}
                    </p>
                  ) : null}
                  <p className="text-[14px] font-semibold break-words text-ink">
                    {c.title}
                  </p>
                  <div className="mt-2.5 flex items-center gap-3">
                    <ProgressBar
                      percent={c.progressPercent}
                      label={t("continue.progressOf", { title: c.title })}
                      className="flex-1"
                    />
                    <span className="w-10 text-end text-xs font-semibold text-ink-soft tabular-nums">
                      {c.progressPercent}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-ink-muted">
                    {c.materialsTotal === 0
                      ? t("continue.noMaterials")
                      : t("continue.materials", {
                          done: c.materialsDone,
                          total: c.materialsTotal,
                        })}
                  </p>
                </div>
                <Link
                  href={courseHref(c.id, { onAcademySite })}
                  className={cx(btnSecondary, "shrink-0")}
                >
                  {c.progressPercent > 0
                    ? t("continue.resume")
                    : t("continue.start")}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function todoText(t, item) {
  switch (item.kind) {
    case "certificate_ready":
      return { title: t("todo.certificateReady"), detail: item.courseTitle };
    case "quiz_retry":
      return {
        title: t("todo.quizRetry", { quiz: item.quizTitle }),
        detail: t("todo.quizRetryDetail", {
          course: item.courseTitle,
          best: item.bestScore,
          min: item.minScore,
        }),
      };
    case "quiz_new":
      return {
        title: t("todo.quizNew", { quiz: item.quizTitle }),
        detail: item.courseTitle,
      };
    default:
      return { title: t("todo.survey"), detail: item.courseTitle };
  }
}

function TodoCard({ t, todo, onAcademySite }) {
  const items = todo.slice(0, LIMITS.todo);
  const more = todo.length - items.length;

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">
          {t("todo.title")}
        </h2>
        {todo.length > 0 ? (
          <span className="rounded-full bg-warm-soft px-2 py-0.5 text-[12px] font-semibold text-warm-800 tabular-nums">
            {todo.length}
          </span>
        ) : null}
      </div>
      <p className="text-[12px] text-ink-muted">{t("todo.subtitle")}</p>

      <div className="mt-4">
        {items.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={t("todo.emptyTitle")}
            body={t("todo.emptyBody")}
          />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => {
              const Icon = TODO_ICONS[item.kind];
              const { title, detail } = todoText(t, item);
              return (
                <li key={`${item.kind}-${item.quizId ?? item.courseId}`}>
                  <Link
                    href={todoHref(item, { onAcademySite })}
                    className="flex items-start gap-3 rounded-xl bg-paper-sunken p-3 transition-colors hover:bg-warm-50"
                  >
                    <span
                      className={cx(
                        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                        item.kind === "certificate_ready"
                          ? "bg-success/15 text-success"
                          : "bg-paper-raised text-warm-800",
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium break-words text-ink">
                        {title}
                      </span>
                      <span className="block text-[12px] break-words text-ink-muted">
                        {detail}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {more > 0 ? (
          <p className="mt-3 text-[12px] text-ink-muted">
            {t("todo.more", { count: more })}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function CertificatesCard({ t, locale, certificates, total }) {
  return (
    <div className={card}>
      <CardHeader
        title={t("certificates.title")}
        subtitle={t("certificates.subtitle")}
        href={total > 0 ? "/dashboard/certificates" : null}
        linkLabel={t("certificates.all")}
      />

      <div className="mt-4">
        {certificates.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title={t("certificates.emptyTitle")}
            body={t("certificates.emptyBody")}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-3">
            {certificates.map((c) => {
              const revoked = c.status === "revoked";
              return (
                <li
                  key={c.code}
                  className="flex flex-col rounded-2xl bg-paper-sunken p-4"
                >
                  <span
                    className={cx(
                      "flex h-9 w-9 items-center justify-center rounded-xl",
                      revoked
                        ? "bg-danger/10 text-danger"
                        : "bg-warm-soft text-warm-800",
                    )}
                  >
                    {revoked ? (
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Award className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <p className="mt-3 text-[14px] font-semibold break-words text-ink">
                    {c.courseTitle}
                  </p>
                  <p className="truncate text-[12px] text-ink-muted">
                    {c.academyName}
                  </p>
                  <p className="mt-2 text-[12px] text-ink-soft">
                    {revoked
                      ? t("certificates.revoked")
                      : t("certificates.issued", {
                          date: formatDate(c.issueDate, locale),
                        })}
                  </p>
                  {!revoked ? (
                    <Link
                      href={`/certificates/${c.code}`}
                      className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
                    >
                      {t("certificates.view")}
                      <ArrowRight
                        className="h-3.5 w-3.5 rtl:rotate-180"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
