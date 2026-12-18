"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Compass,
  GraduationCap,
  ListChecks,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Avatar } from "@/components/profile/avatar";
import { CourseTileArt } from "@/components/courses/course-tile";
import { cx, formatDate } from "@/components/courses/ui";
import { StudentBand } from "@/components/dashboard/student-band";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress";
import { SectionHead } from "@/components/ui/section-head";
import { StatsRow } from "@/components/ui/stats-row";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";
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

/**
 * Student home (60:2 / 60:132): a green band with the greeting and the next
 * course to study, the to-do list beside it, then stats, the other unfinished
 * courses and the latest certificates.
 */
export function StudentOverview({ name, photoUrl, dashboard }) {
  const t = useTranslations("StudentHome");
  const locale = useLocale();
  const { academy, stats, courses, todo, certificates } = dashboard;
  const onAcademySite = Boolean(academy);

  if (stats.enrolled === 0) {
    return (
      <div className="w-full">
        <StudentBand>
          <Greeting t={t} name={name} photoUrl={photoUrl} academy={academy} />
        </StudentBand>
        <div className="mx-auto w-full max-w-7xl p-4 sm:p-8">
          <EmptyCard
            as="h2"
            icon={Compass}
            title={t("empty.title")}
            body={
              academy
                ? t("empty.bodyAcademy", { academy: academy.name })
                : t("empty.body")
            }
            action={
              <Button kind="green" href="/dashboard/explore">
                {t("empty.cta")}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const items = continueCourses(courses);
  const [focus, ...others] = items;

  return (
    <div className="w-full">
      <StudentBand>
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-8">
            <Greeting t={t} name={name} photoUrl={photoUrl} academy={academy} />
            {focus ? (
              <FocusCourse t={t} course={focus} onAcademySite={onAcademySite} />
            ) : (
              <div className="flex items-start gap-3">
                <Sparkles
                  className="mt-1 h-6 w-6 shrink-0 text-warm"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xl font-bold text-white">
                    {t("continue.doneTitle")}
                  </p>
                  <p className="mt-1 text-base text-on-green">
                    {t("continue.doneBody")}
                  </p>
                </div>
              </div>
            )}
          </div>
          <TodoCard t={t} todo={todo} onAcademySite={onAcademySite} />
        </div>
      </StudentBand>

      <div className="mx-auto w-full max-w-7xl space-y-12 p-4 sm:p-8">
        <StatsRow
          items={[
            {
              key: "enrolled",
              value: stats.enrolled,
              label: t("stats.enrolled"),
              hint: t("stats.inProgress", { count: stats.inProgress }),
            },
            {
              key: "completed",
              value: stats.completed,
              label: t("stats.completed"),
              hint: t("stats.completedHint"),
            },
            {
              key: "certificates",
              value: stats.certificates,
              label: t("stats.certificates"),
              hint: t("stats.certificatesHint"),
            },
            {
              key: "quiz",
              value:
                stats.avgQuizScore == null ? "-" : `${stats.avgQuizScore}%`,
              label: t("stats.avgQuizScore"),
              hint:
                stats.avgQuizScore == null
                  ? t("stats.avgQuizScoreEmpty")
                  : t("stats.avgQuizScoreHint"),
            },
          ]}
        />

        {others.length > 0 ? (
          <section className="space-y-6">
            <SectionHead
              title={t("continue.title")}
              meta={t("continue.subtitle")}
              link={{ href: "/dashboard/learning", label: t("continue.all") }}
            />
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {others.map((c, i) => (
                <ContinueTile
                  key={c.id}
                  t={t}
                  course={c}
                  index={i + 1}
                  onAcademySite={onAcademySite}
                />
              ))}
            </ul>
          </section>
        ) : null}

        <CertificatesSection
          t={t}
          locale={locale}
          certificates={certificates}
          total={stats.certificates}
        />
      </div>
    </div>
  );
}

function Greeting({ t, name, photoUrl, academy }) {
  return (
    <div className="flex items-center gap-4">
      <Avatar url={photoUrl} name={name} className="h-14 w-14 text-lg" />
      <div className="min-w-0">
        <h1 className="font-display text-3xl break-words text-white sm:text-4xl">
          {name ? t("greeting", { name }) : t("greetingNoName")}
        </h1>
        <p className="mt-1 text-base text-on-green">
          {academy ? (
            <bdi>{t("subtitleAcademy", { academy: academy.name })}</bdi>
          ) : (
            t("subtitle")
          )}
        </p>
      </div>
    </div>
  );
}

/** The next course to study, set large on the band (60:2). */
function FocusCourse({ t, course: c, onAcademySite }) {
  return (
    <div className="max-w-3xl">
      {c.academyName && !onAcademySite ? (
        <p dir="auto" className="text-base text-on-green">
          {c.academyName}
        </p>
      ) : null}
      <h2
        dir="auto"
        className="font-display text-4xl leading-tight break-words text-white sm:text-6xl"
      >
        {c.title}
      </h2>
      <span className="mt-4 block h-1 w-full rounded-full bg-warm" />
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <ProgressBar
          percent={c.progressPercent}
          label={t("continue.progressOf", { title: c.title })}
          surface="green"
          className="w-full max-w-xs"
        />
        <p className="text-base text-on-green tabular-nums">
          {c.progressPercent}% -{" "}
          {c.materialsTotal === 0
            ? t("continue.noMaterials")
            : t("continue.materials", {
                done: c.materialsDone,
                total: c.materialsTotal,
              })}
        </p>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          kind="gold"
          surface="green"
          href={courseHref(c.id, { onAcademySite })}
        >
          {c.progressPercent > 0 ? t("continue.resume") : t("continue.start")}
          <ArrowRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </Button>
        <Button kind="outline" surface="green" href="/dashboard/learning">
          {t("continue.all")}
        </Button>
      </div>
    </div>
  );
}

function ContinueTile({ t, course: c, index, onAcademySite }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-border bg-paper-raised">
      <CourseTileArt course={c} index={index} className="h-28" />
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div>
          {c.academyName && !onAcademySite ? (
            <p dir="auto" className="truncate text-sm text-ink-muted">
              {c.academyName}
            </p>
          ) : null}
          <h3 dir="auto" className="text-lg font-bold break-words text-ink">
            {c.title}
          </h3>
        </div>
        <div>
          <ProgressBar
            percent={c.progressPercent}
            label={t("continue.progressOf", { title: c.title })}
          />
          <p className="mt-2 text-sm text-ink-soft tabular-nums">
            {c.progressPercent}% -{" "}
            {c.materialsTotal === 0
              ? t("continue.noMaterials")
              : t("continue.materials", {
                  done: c.materialsDone,
                  total: c.materialsTotal,
                })}
          </p>
        </div>
        <Button
          kind="outline"
          href={courseHref(c.id, { onAcademySite })}
          className="mt-auto w-fit"
        >
          {c.progressPercent > 0 ? t("continue.resume") : t("continue.start")}
        </Button>
      </div>
    </li>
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

/** Dark card on the band (60:2 "What's ahead"), fed by the real to-do list. */
function TodoCard({ t, todo, onAcademySite }) {
  const items = todo.slice(0, LIMITS.todo);
  const more = todo.length - items.length;

  return (
    <section
      data-surface="dark"
      aria-labelledby="todo-heading"
      className="rounded-3xl bg-surface-dark p-6 text-white"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="todo-heading" className="text-lg font-bold text-white">
          {t("todo.title")}
        </h2>
        {todo.length > 0 ? (
          <span className="rounded-full bg-warm px-3 py-0.5 text-sm font-bold text-warm-foreground tabular-nums">
            {todo.length}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-on-green">{t("todo.subtitle")}</p>

      {items.length === 0 ? (
        <div className="mt-5 flex items-start gap-3">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-warm"
            aria-hidden="true"
          />
          <div>
            <p className="text-base font-bold">{t("todo.emptyTitle")}</p>
            <p className="text-sm text-on-green">{t("todo.emptyBody")}</p>
          </div>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-white/15">
          {items.map((item) => {
            const Icon = TODO_ICONS[item.kind] ?? ListChecks;
            const { title, detail } = todoText(t, item);
            return (
              <li key={`${item.kind}-${item.quizId ?? item.courseId}`}>
                <Link
                  href={todoHref(item, { onAcademySite })}
                  className="flex min-h-11 items-start gap-3 rounded-lg py-3 hover:bg-white/5"
                >
                  <Icon
                    className="mt-0.5 h-5 w-5 shrink-0 text-warm"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span
                      dir="auto"
                      className="block text-base font-bold break-words"
                    >
                      {title}
                    </span>
                    <span
                      dir="auto"
                      className="block text-sm break-words text-on-green"
                    >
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
        <p className="mt-3 text-sm text-on-green">
          {t("todo.more", { count: more })}
        </p>
      ) : null}
    </section>
  );
}

function CertificatesSection({ t, locale, certificates, total }) {
  return (
    <section className="space-y-6">
      <SectionHead
        title={t("certificates.title")}
        meta={t("certificates.subtitle")}
        link={
          total > 0
            ? { href: "/dashboard/certificates", label: t("certificates.all") }
            : null
        }
      />
      {certificates.length === 0 ? (
        <EmptyCard
          icon={GraduationCap}
          title={t("certificates.emptyTitle")}
          body={t("certificates.emptyBody")}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {certificates.map((c) => {
            const revoked = c.status === "revoked";
            return (
              <li
                key={c.code}
                className={cx(
                  "flex flex-col rounded-3xl border-2 bg-paper-raised p-6",
                  revoked ? "border-border" : "border-warm",
                )}
              >
                {revoked ? (
                  <ShieldAlert
                    className="h-7 w-7 text-danger"
                    aria-hidden="true"
                  />
                ) : (
                  <Award className="h-7 w-7 text-warm" aria-hidden="true" />
                )}
                <h3
                  dir="auto"
                  className="mt-3 font-display text-xl break-words text-ink"
                >
                  {c.courseTitle}
                </h3>
                <p dir="auto" className="truncate text-sm text-ink-soft">
                  {c.academyName}
                </p>
                <p className="mt-3">
                  {revoked ? (
                    <Tag tone="danger">{t("certificates.revoked")}</Tag>
                  ) : (
                    <span className="text-sm text-ink-muted">
                      {t("certificates.issued", {
                        date: formatDate(c.issueDate, locale),
                      })}{" "}
                      - <bdi dir="ltr">{c.code}</bdi>
                    </span>
                  )}
                </p>
                {!revoked ? (
                  <Link
                    href={`/certificates/${c.code}`}
                    className="mt-4 inline-flex min-h-11 w-fit items-center gap-1.5 text-base font-bold text-primary underline-offset-4 hover:underline"
                  >
                    {t("certificates.view")}
                    <ArrowRight
                      className="h-4 w-4 rtl:-scale-x-100"
                      aria-hidden="true"
                    />
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
