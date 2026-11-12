"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  Building2,
  Loader2,
  Lock,
  FileText,
  Video,
  Image as ImageIcon,
  Presentation,
  File,
  BookOpenText,
  CalendarCheck,
  GalleryVerticalEnd,
  MessageCircleQuestion,
  Radio,
  Wrench,
  Archive,
  CheckCircle2,
  Circle,
  ChevronRight,
  Clock,
  HelpCircle,
  ListChecks,
  ClipboardList,
  Lock as LockIcon,
  Award,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import {
  leaveAction,
  materialCompletionAction,
} from "@/app/dashboard/explore/actions";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  formatBytes,
  formatDate,
} from "@/components/courses/ui";
import { Price } from "@/components/courses/price";
import { ProgressBar } from "@/components/courses/progress-bar";

const ICONS = {
  pdf: FileText,
  document: FileText,
  video: Video,
  image: ImageIcon,
  presentation: Presentation,
  other: File,
};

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
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <Link
        href={
          back?.href ??
          (course.isEnrolled ? "/dashboard/learning" : "/dashboard/explore")
        }
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {back?.label ??
          (course.isEnrolled ? t("nav.learning") : t("nav.explore"))}
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={card}>
            {course.academy ? (
              <p className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                {course.academy.name}
                {course.category ? ` · ${course.category}` : ""}
              </p>
            ) : null}
            <h1 className="mt-2 text-2xl font-semibold tracking-tight break-words text-ink">
              {course.title}
            </h1>
            {course.description ? (
              <p className="mt-4 text-[15px] leading-relaxed whitespace-pre-line text-ink-soft">
                {course.description}
              </p>
            ) : null}
            {course.isEnrolled ? <WorkspaceLinks courseId={course.id} /> : null}
          </section>

          <section aria-labelledby="student-materials" className={card}>
            <h2
              id="student-materials"
              className="text-base font-semibold text-ink"
            >
              {tc("materials.title")}
            </h2>
            {course.progress && course.materials.length > 0 ? (
              <div className="mt-3 space-y-2">
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="text-ink-soft">
                    {t("course.progressCount", {
                      done: course.progress.completedCount,
                      total: course.progress.totalCount,
                    })}
                  </span>
                  <span className="font-semibold text-ink tabular-nums">
                    {course.progress.percent}%
                  </span>
                </div>
                <ProgressBar
                  percent={course.progress.percent}
                  label={t("course.progressTitle")}
                />
              </div>
            ) : null}
            {course.isEnrolled || course.isOwner ? (
              course.materials.length === 0 ? (
                <p className="mt-4 text-sm text-ink-muted">
                  {t("course.noMaterials")}
                </p>
              ) : (
                <ol className="mt-4 divide-y divide-border rounded-xl border border-border">
                  {course.materials.map((m, i) => {
                    const Icon = ICONS[m.type] ?? File;
                    return (
                      <li
                        key={m.id}
                        className="flex flex-wrap items-center gap-3 px-3 py-2.5"
                      >
                        <span className="w-5 shrink-0 text-center text-[12px] text-ink-faint tabular-nums">
                          {i + 1}
                        </span>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-sunken text-ink-soft">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className="truncate text-sm font-medium text-ink"
                            title={m.title}
                          >
                            {m.title}
                          </p>
                          <p className="text-[12px] text-ink-muted">
                            {tc(`materials.types.${m.type}`)}
                            {m.sizeBytes != null
                              ? ` · ${formatBytes(m.sizeBytes, locale)}`
                              : ""}
                          </p>
                        </div>
                        {m.url ? (
                          // Opens the lesson viewer (PDF, slides, video…) rather than the raw
                          // file: a browser downloads files it can't display, like .pptx.
                          <Link
                            href={`/dashboard/learning/${course.id}?m=${m.id}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-primary hover:bg-primary-soft"
                          >
                            <BookOpenText
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            {tc("materials.open")}
                          </Link>
                        ) : null}
                        {course.progress ? (
                          <CompletionToggle courseId={course.id} material={m} />
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )
            ) : (
              <p className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-sm text-ink-muted">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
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

        <aside className="space-y-6">
          <section className={card}>
            <p className="text-2xl font-semibold text-ink">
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
          </section>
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
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-5">
      <Link href={base} className={btnPrimary}>
        <BookOpenText className="h-4 w-4" aria-hidden="true" />
        {t("overview.openLessons")}
      </Link>
      {links.map(({ key, path, icon: Icon }) => (
        <Link key={key} href={base + path} className={btnSecondary}>
          <Icon className="h-4 w-4" aria-hidden="true" />
          {t(`shell.tabs.${key}`)}
        </Link>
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
        .join(" · "),
    });
  if (criteria.survey.required && criteria.survey.exists)
    rows.push({
      key: "survey",
      met: criteria.survey.met,
      label: t("criteria.survey"),
    });

  return (
    <section
      aria-labelledby="student-certificate"
      className={cx(
        card,
        cert && cert.status === "valid" ? "ring-2 ring-warning/40" : "",
      )}
    >
      <h2
        id="student-certificate"
        className="inline-flex items-center gap-2 text-base font-semibold text-ink"
      >
        <Award className="h-4 w-4 text-ink-soft" aria-hidden="true" />
        {t("cardTitle")}
      </h2>

      {cert ? (
        cert.status === "revoked" ? (
          <p className="mt-3 flex items-start gap-2 text-sm text-danger">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {t("revokedNote")}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-ink-soft">
              {t("earned", { date: formatDate(cert.issueDate, locale) })}
            </p>
            <Link
              href={`/certificates/${cert.code}`}
              target="_blank"
              className={btnPrimary}
            >
              {t("open")}
            </Link>
          </div>
        )
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-soft">
            {rows.length ? t("toEarn") : t("noCriteria")}
          </p>
          {rows.length ? (
            <ul className="mt-3 space-y-2">
              {rows.map((r) => (
                <li key={r.key} className="flex items-start gap-2 text-sm">
                  {r.met ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0">
                    <span className={r.met ? "text-ink" : "text-ink-soft"}>
                      {r.label}
                    </span>
                    <span className="sr-only">
                      {" "}
                      — {r.met ? t("criteria.done") : t("criteria.notDone")}
                    </span>
                    {r.detail ? (
                      <span className="block text-[12px] text-ink-muted">
                        {r.detail}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

/** The course survey: locked until every material is done, then open once, then "thanks". */
function SurveySection({ courseId, survey }) {
  const t = useTranslations("StudentSurvey");
  const locale = useLocale();
  const open = survey.completed && !survey.submittedAt;
  return (
    <section
      aria-labelledby="student-survey"
      className={cx(card, open ? "ring-2 ring-primary/30" : "")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2
          id="student-survey"
          className="inline-flex items-center gap-2 text-base font-semibold text-ink"
        >
          <ClipboardList className="h-4 w-4 text-ink-soft" aria-hidden="true" />
          {t("title")}
        </h2>
        {survey.isRequired ? (
          <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[12px] font-semibold text-warning">
            {t("required")}
          </span>
        ) : null}
      </div>
      {survey.submittedAt ? (
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {t("submittedOn", { date: formatDate(survey.submittedAt, locale) })}
        </p>
      ) : survey.completed ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-ink-soft">{t("cardOpen")}</p>
          <Link
            href={`/dashboard/explore/${courseId}/survey`}
            className={btnPrimary}
          >
            {t("start")}
          </Link>
        </div>
      ) : (
        <p className="mt-3 flex items-start gap-2 text-sm text-ink-muted">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t("lockedBody")}
        </p>
      )}
    </section>
  );
}

/** Published quizzes with the student's best score; each opens the quiz page. */
export function QuizzesSection({ courseId, quizzes }) {
  const t = useTranslations("StudentQuizzes");
  return (
    <section aria-labelledby="student-quizzes" className={card}>
      <h2
        id="student-quizzes"
        className="inline-flex items-center gap-2 text-base font-semibold text-ink"
      >
        <ListChecks className="h-4 w-4 text-ink-soft" aria-hidden="true" />
        {t("sectionTitle")}
      </h2>
      {quizzes.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
          {quizzes.map((q) => (
            <li key={q.id}>
              <Link
                href={`/dashboard/explore/${courseId}/quizzes/${q.id}`}
                className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-paper-sunken"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-sunken text-ink-soft">
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-sm font-medium text-ink"
                    title={q.title}
                  >
                    {q.title}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 text-[12px] text-ink-muted">
                    <span>
                      {t("questionCount", { count: q.questionCount })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {q.durationMinutes
                        ? t("minutes", { count: q.durationMinutes })
                        : t("untimed")}
                    </span>
                  </p>
                </div>
                <span
                  className={cx(
                    "shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums",
                    q.bestScore == null
                      ? "bg-paper-sunken text-ink-soft"
                      : "bg-success/15 text-success",
                  )}
                >
                  {q.bestScore == null
                    ? t("notTaken")
                    : t("best", { score: q.bestScore })}
                </span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-ink-faint rtl:rotate-180"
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

/** "Mark as done" for one material. The server recomputes the course percentage. */
function CompletionToggle({ courseId, material }) {
  const t = useTranslations("Learning");
  const [state, formAction, pending] = useActionState(
    materialCompletionAction,
    {},
  );
  const done = material.completed;
  const Icon = pending ? Loader2 : done ? CheckCircle2 : Circle;

  return (
    <form action={formAction} className="contents">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="materialId" value={material.id} />
      <input type="hidden" name="completed" value={done ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        aria-pressed={done}
        aria-label={t(done ? "course.markNotDoneAria" : "course.markDoneAria", {
          title: material.title,
        })}
        className={cx(
          "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors disabled:opacity-60 sm:w-36",
          done
            ? "text-success hover:bg-success/10"
            : "text-ink-soft hover:bg-paper-sunken hover:text-ink",
        )}
      >
        <Icon
          className={cx("h-4 w-4", pending && "animate-spin")}
          aria-hidden="true"
        />
        <span className="hidden sm:inline">
          {t(done ? "course.done" : "course.markDone")}
        </span>
      </button>
      {state?.error ? (
        <p role="alert" className="basis-full text-[12px] text-danger">
          {t(
            "errors." +
              (["not_enrolled", "not_found", "unauthenticated"].includes(
                state.error,
              )
                ? state.error
                : "unknown"),
          )}
        </p>
      ) : null}
    </form>
  );
}

function EnrollPanel({ course, viewerIsInstructor, joinHref }) {
  const t = useTranslations("Learning");
  const [leaveState, leaveFormAction, leaving] = useActionState(
    leaveAction,
    {},
  );
  const [confirmLeave, setConfirmLeave] = useState(false);

  if (course.isOwner || (viewerIsInstructor && !course.isEnrolled)) return null;

  // Signed-out visitor on the academy page: sign up, then come back here.
  if (joinHref) {
    return (
      <Link href={joinHref} className={cx(btnPrimary, "mt-4 w-full")}>
        {t("course.enroll")}
      </Link>
    );
  }

  if (course.isEnrolled) {
    return (
      <div className="mt-4 space-y-3">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {t("course.enrolled")}
        </p>
        {course.status === "archived" ? (
          <p className="flex items-start gap-2 text-[13px] text-ink-soft">
            <Archive className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t("course.archivedNote")}
          </p>
        ) : null}
        {leaveState?.error ? (
          <p role="alert" className="text-[13px] text-danger">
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
            className="space-y-2 rounded-xl border border-danger/30 bg-danger/5 p-3"
          >
            <input type="hidden" name="courseId" value={course.id} />
            <p className="text-[13px] leading-relaxed text-ink">
              {t("course.leaveWarning")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={leaving}
                autoFocus
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-danger px-3 text-[13px] font-semibold text-danger-foreground disabled:opacity-50"
              >
                {leaving ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {t("course.confirmLeave")}
              </button>
              <button
                type="button"
                disabled={leaving}
                onClick={() => setConfirmLeave(false)}
                className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] text-ink-soft hover:bg-paper-sunken"
              >
                {t("course.cancel")}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmLeave(true)}
            className={cx(btnSecondary, "w-full")}
          >
            {t("course.leave")}
          </button>
        )}
      </div>
    );
  }

  const blocked = course.blockReason;

  return (
    <div className="mt-4 space-y-3">
      {blocked === "maintenance" ? (
        <p className="flex items-start gap-2 text-[13px] text-ink-soft">
          <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t("course.maintenance")}
        </p>
      ) : blocked === "paid" ? (
        <p className="text-[13px] leading-relaxed text-ink-soft">
          {t("course.paidSoon")}
        </p>
      ) : blocked ? (
        <p className="text-[13px] text-ink-soft">{t("course.unavailable")}</p>
      ) : null}

      {blocked ? (
        <button type="button" disabled className={cx(btnPrimary, "w-full")}>
          {t("course.enroll")}
        </button>
      ) : (
        <Link
          href={`/dashboard/explore/${course.id}/enroll`}
          className={cx(btnPrimary, "w-full")}
        >
          {t("course.enroll")}
        </Link>
      )}
    </div>
  );
}
