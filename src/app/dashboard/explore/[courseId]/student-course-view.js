"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Archive,
  ArrowRight,
  Award,
  BookOpenText,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  GalleryVerticalEnd,
  HelpCircle,
  ListChecks,
  Loader2,
  Lock,
  MessageCircleQuestion,
  Radio,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";
import { leaveAction } from "@/app/dashboard/explore/actions";
import { cx, formatBytes, formatDate } from "@/components/courses/ui";
import { Price } from "@/components/courses/price";
import { SectionCard } from "@/components/courses/section-card";
import { CompletionToggle } from "@/components/learning/completion-toggle";
import {
  BandBackLink,
  BandTitle,
  StudentBand,
} from "@/components/dashboard/student-band";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress";
import { SectionHead } from "@/components/ui/section-head";
import { EmptyCard } from "@/components/ui/states";
import { Tag } from "@/components/ui/tag";

/**
 * Course details (69:301 / 69:479): the band with the title, the description and
 * what's inside, and a price panel to join. Paid courses can't be self-enrolled,
 * so their panel shows the price and the paid note instead of a join button.
 * Also used on the academy's public course page.
 */
export function StudentCourseView({
  course,
  quizzes = [],
  survey = null,
  certificate = null,
  viewerIsInstructor = false,
  back = null,
  joinHref = null,
}) {
  const t = useTranslations("Learning");
  const tc = useTranslations("Courses");
  const locale = useLocale();

  return (
    <div className="w-full">
      <StudentBand>
        <BandBackLink
          href={
            back?.href ??
            (course.isEnrolled ? "/dashboard/learning" : "/dashboard/explore")
          }
        >
          {back?.label ??
            (course.isEnrolled ? t("nav.learning") : t("nav.explore"))}
        </BandBackLink>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <BandTitle className="max-w-4xl min-w-0">{course.title}</BandTitle>
          {course.academy || course.category ? (
            <p className="flex flex-wrap gap-2">
              {course.academy ? (
                <Tag tone="light">
                  <bdi>{course.academy.name}</bdi>
                </Tag>
              ) : null}
              {course.category ? (
                <Tag tone="light">
                  <bdi>{course.category}</bdi>
                </Tag>
              ) : null}
            </p>
          ) : null}
        </div>
      </StudentBand>

      <div className="mx-auto grid w-full max-w-7xl items-start gap-10 p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-12">
          {course.description || course.isEnrolled ? (
            <div className="space-y-6">
              {course.description ? (
                <p
                  dir="auto"
                  className="max-w-prose text-lg leading-relaxed whitespace-pre-line text-ink"
                >
                  {course.description}
                </p>
              ) : null}
              {course.isEnrolled ? (
                <WorkspaceLinks courseId={course.id} />
              ) : null}
            </div>
          ) : null}

          <section className="space-y-4">
            <SectionHead
              title={tc("materials.title")}
              meta={
                course.progress && course.materials.length > 0
                  ? t("course.progressCount", {
                      done: course.progress.completedCount,
                      total: course.progress.totalCount,
                    })
                  : null
              }
            />
            {course.progress && course.materials.length > 0 ? (
              <ProgressBar
                percent={course.progress.percent}
                label={t("course.progressTitle")}
              />
            ) : null}
            {course.isEnrolled || course.isOwner ? (
              course.materials.length === 0 ? (
                <p className="text-base text-ink-muted">
                  {t("course.noMaterials")}
                </p>
              ) : (
                <ol className="divide-y divide-border">
                  {course.materials.map((m, i) => (
                    <li
                      key={m.id}
                      className="flex flex-wrap items-center gap-4 py-4"
                    >
                      <span className="w-8 shrink-0 text-3xl leading-none font-light text-ink-muted tabular-nums rtl:font-normal">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          dir="auto"
                          className="truncate text-lg font-bold text-ink"
                          title={m.title}
                        >
                          {m.title}
                        </p>
                        <p className="text-sm text-ink-muted">
                          {[
                            tc(`materials.types.${m.type}`),
                            m.sizeBytes != null
                              ? formatBytes(m.sizeBytes, locale)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" - ")}
                        </p>
                      </div>
                      {m.url ? (
                        // Opens the lesson viewer (PDF, slides, video…) rather than the raw
                        // file: a browser downloads files it can't display, like .pptx.
                        <Link
                          href={`/dashboard/learning/${course.id}?m=${m.id}`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-base font-bold text-primary underline-offset-4 hover:underline"
                        >
                          <BookOpenText
                            className="h-5 w-5"
                            aria-hidden="true"
                          />
                          {tc("materials.open")}
                        </Link>
                      ) : null}
                      {course.progress ? (
                        <CompletionToggle
                          compact
                          courseId={course.id}
                          material={m}
                        />
                      ) : null}
                    </li>
                  ))}
                </ol>
              )
            ) : (
              <p className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-border-strong px-5 py-6 text-base text-ink-soft">
                <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t("course.materialsLocked")}
              </p>
            )}
          </section>

          {course.isEnrolled ? (
            <QuizzesSection courseId={course.id} quizzes={quizzes} />
          ) : null}

          {course.isEnrolled && survey ? (
            <SurveySection courseId={course.id} survey={survey} />
          ) : null}

          {course.isEnrolled && certificate?.enabled ? (
            <CertificateSection certificate={certificate} />
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-6">
          <div className="rounded-3xl border-2 border-ink bg-paper-raised p-6">
            <p className="font-display text-5xl text-ink">
              <Price
                price={course.price}
                locale={locale}
                freeLabel={tc("list.free")}
              />
            </p>
            <EnrollPanel
              course={course}
              viewerIsInstructor={viewerIsInstructor}
              joinHref={joinHref}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Everything the student can use in this course, one click away (lessons and the AI tools). */
function WorkspaceLinks({ courseId }) {
  const t = useTranslations("StudentAI");
  const base = `/dashboard/learning/${courseId}`;
  const links = [
    { key: "assistant", path: "/assistant", icon: MessageCircleQuestion },
    { key: "flashcards", path: "/flashcards", icon: GalleryVerticalEnd },
    { key: "plan", path: "/plan", icon: CalendarCheck },
    { key: "live", path: "/live", icon: Radio },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button kind="gold" href={base}>
        <BookOpenText className="h-5 w-5" aria-hidden="true" />
        {t("overview.openLessons")}
      </Button>
      {links.map(({ key, path, icon: Icon }) => (
        <Button key={key} kind="outline" href={base + path}>
          <Icon className="h-5 w-5" aria-hidden="true" />
          {t(`shell.tabs.${key}`)}
        </Button>
      ))}
    </div>
  );
}

/** Certificate: the checklist of criteria, then the certificate once issued (FR83/FR84). */
function CertificateSection({ certificate }) {
  const t = useTranslations("StudentCertificates");
  const locale = useLocale();
  const { criteria, certificate: cert } = certificate;
  const rows = [];
  if (criteria.materials.required)
    rows.push({
      key: "materials",
      met: criteria.materials.met,
      label: t("criteria.materials"),
    });
  if (criteria.quizzes.minScore != null)
    rows.push({
      key: "quizzes",
      met: criteria.quizzes.met,
      label: t("criteria.quizzes", { min: criteria.quizzes.minScore }),
      detail: criteria.quizzes.items
        .map(
          (q) =>
            `${q.title}: ${q.bestScore == null ? t("criteria.notTaken") : `${q.bestScore}%`}`,
        )
        .join(" - "),
    });
  if (criteria.survey.required && criteria.survey.exists)
    rows.push({
      key: "survey",
      met: criteria.survey.met,
      label: t("criteria.survey"),
    });

  return (
    <SectionCard
      icon={Award}
      title={t("cardTitle")}
      className={cx(cert && cert.status === "valid" ? "ring-2 ring-warm" : "")}
    >
      {cert ? (
        cert.status === "revoked" ? (
          <p className="flex items-start gap-2 text-base text-danger">
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0"
              aria-hidden="true"
            />
            {t("revokedNote")}
          </p>
        ) : (
          <div className="space-y-4">
            <p className="text-base text-ink-soft">
              {t("earned", { date: formatDate(cert.issueDate, locale) })}
            </p>
            <Button
              kind="gold"
              href={`/certificates/${cert.code}`}
              target="_blank"
            >
              {t("open")}
            </Button>
          </div>
        )
      ) : (
        <>
          <p className="text-base text-ink-soft">
            {rows.length ? t("toEarn") : t("noCriteria")}
          </p>
          {rows.length ? (
            <ol className="mt-2 divide-y divide-border">
              {rows.map((r, i) => (
                <li key={r.key} className="flex items-start gap-4 py-4">
                  <span className="w-7 shrink-0 text-3xl leading-none font-light text-ink-muted tabular-nums rtl:font-normal">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold text-ink">
                      {r.label}
                    </span>
                    {r.detail ? (
                      <span dir="auto" className="block text-sm text-ink-muted">
                        {r.detail}
                      </span>
                    ) : null}
                  </span>
                  <Tag tone={r.met ? "green" : "neutral"} className="shrink-0">
                    {r.met ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {r.met ? t("criteria.done") : t("criteria.notDone")}
                  </Tag>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      )}
    </SectionCard>
  );
}

/** The course survey: locked until every material is done, then open once, then "thanks". */
function SurveySection({ courseId, survey }) {
  const t = useTranslations("StudentSurvey");
  const locale = useLocale();
  const open = survey.completed && !survey.submittedAt;
  return (
    <SectionCard
      icon={ClipboardList}
      title={t("title")}
      action={survey.isRequired ? <Tag tone="gold">{t("required")}</Tag> : null}
      className={open ? "ring-2 ring-primary" : ""}
    >
      {survey.submittedAt ? (
        <p className="inline-flex items-center gap-2 text-base text-success">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          {t("submittedOn", { date: formatDate(survey.submittedAt, locale) })}
        </p>
      ) : survey.completed ? (
        <div className="space-y-4">
          <p className="text-base text-ink-soft">{t("cardOpen")}</p>
          <Button kind="gold" href={`/dashboard/explore/${courseId}/survey`}>
            {t("start")}
          </Button>
        </div>
      ) : (
        <p className="flex items-start gap-2 text-base text-ink-soft">
          <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          {t("lockedBody")}
        </p>
      )}
    </SectionCard>
  );
}

/** Published quizzes with the student's best score; each opens the quiz page. */
export function QuizzesSection({ courseId, quizzes }) {
  const t = useTranslations("StudentQuizzes");
  return (
    <section className="space-y-4">
      <SectionHead title={t("sectionTitle")} />
      {quizzes.length === 0 ? (
        <EmptyCard icon={ListChecks} title={t("empty")} />
      ) : (
        <ul className="divide-y divide-border">
          {quizzes.map((q) => (
            <li key={q.id}>
              <Link
                href={`/dashboard/explore/${courseId}/quizzes/${q.id}`}
                className="flex min-h-11 items-center gap-4 rounded-2xl px-2 py-4 transition-colors hover:bg-paper-sunken"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warm-50 text-gold-text">
                  <HelpCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    dir="auto"
                    className="truncate text-lg font-bold text-ink"
                    title={q.title}
                  >
                    {q.title}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
                    <span>
                      {t("questionCount", { count: q.questionCount })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      {q.durationMinutes
                        ? t("minutes", { count: q.durationMinutes })
                        : t("untimed")}
                    </span>
                  </p>
                </div>
                <Tag
                  tone={q.bestScore == null ? "neutral" : "green"}
                  className="shrink-0 tabular-nums"
                >
                  {q.bestScore == null
                    ? t("notTaken")
                    : t("best", { score: q.bestScore })}
                </Tag>
                <ArrowRight
                  className="h-5 w-5 shrink-0 text-ink rtl:-scale-x-100"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const DANGER_BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-transparent bg-danger px-6 text-base font-bold text-danger-foreground disabled:opacity-50";

function EnrollPanel({ course, viewerIsInstructor, joinHref }) {
  const t = useTranslations("Learning");
  const [leaveState, leaveFormAction, leaving] = useActionState(
    leaveAction,
    {},
  );
  const [confirmLeave, setConfirmLeave] = useState(false);

  if (course.isOwner || (viewerIsInstructor && !course.isEnrolled)) return null;

  // Paid courses can't be self-enrolled (payment_ready_enrollments.sql): the
  // price above and this note, no join button.
  if (!course.isEnrolled && course.blockReason === "paid") {
    return (
      <p className="mt-4 text-base leading-relaxed text-ink-soft">
        {t("course.paidSoon")}
      </p>
    );
  }

  // Signed-out visitor on the academy page: sign up, then come back here.
  if (joinHref) {
    return (
      <Button kind="gold" href={joinHref} className="mt-5 w-full">
        {t("course.enroll")}
      </Button>
    );
  }

  if (course.isEnrolled) {
    return (
      <div className="mt-5 space-y-4">
        <p className="inline-flex items-center gap-2 text-base font-bold text-success">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          {t("course.enrolled")}
        </p>
        {course.status === "archived" ? (
          <p className="flex items-start gap-2 text-sm text-ink-soft">
            <Archive className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t("course.archivedNote")}
          </p>
        ) : null}
        {leaveState?.error ? (
          <p role="alert" className="text-sm text-danger">
            {t(
              "errors." +
                (leaveState.error === "not_enrolled"
                  ? "not_enrolled"
                  : "unknown"),
            )}
          </p>
        ) : null}
        {confirmLeave ? (
          <form
            action={leaveFormAction}
            className="space-y-3 rounded-2xl border-2 border-danger bg-danger/5 p-4"
          >
            <input type="hidden" name="courseId" value={course.id} />
            <p className="text-base leading-relaxed text-ink">
              {t("course.leaveWarning")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={leaving}
                autoFocus
                className={DANGER_BUTTON}
              >
                {leaving ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {t("course.confirmLeave")}
              </button>
              <Button
                kind="outline"
                disabled={leaving}
                onClick={() => setConfirmLeave(false)}
              >
                {t("course.cancel")}
              </Button>
            </div>
          </form>
        ) : (
          <Button
            kind="outline"
            onClick={() => setConfirmLeave(true)}
            className="w-full"
          >
            {t("course.leave")}
          </Button>
        )}
      </div>
    );
  }

  const blocked = course.blockReason;

  return (
    <div className="mt-5 space-y-4">
      {blocked === "maintenance" ? (
        <p className="flex items-start gap-2 text-base text-ink-soft">
          <Wrench className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          {t("course.maintenance")}
        </p>
      ) : blocked ? (
        <p className="text-base text-ink-soft">{t("course.unavailable")}</p>
      ) : null}

      {blocked ? (
        <Button kind="gold" disabled className="w-full">
          {t("course.enroll")}
        </Button>
      ) : (
        <Button
          kind="gold"
          href={`/dashboard/explore/${course.id}/enroll`}
          className="w-full"
        >
          {t("course.enroll")}
        </Button>
      )}
    </div>
  );
}
