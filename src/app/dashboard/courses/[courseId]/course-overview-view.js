"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  CircleHelp,
  FileText,
  Loader2,
  Pencil,
  TriangleAlert,
  Users,
} from "lucide-react";
import { deleteCourseAction } from "@/app/dashboard/courses/actions";
import { CourseForm } from "@/components/courses/course-form";
import { AcademyNotices } from "@/components/courses/academy-cards";
import { FormAlert } from "@/components/courses/form-alert";
import { SectionCard } from "@/components/courses/section-card";
import { btnSecondary, cx } from "@/components/courses/ui";

export function CourseOverviewView({ course }) {
  const t = useTranslations("CourseOverview");
  const base = `/dashboard/courses/${course.id}`;

  return (
    <div className="space-y-6">
      {course.academy ? <AcademyNotices academy={course.academy} /> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard
          icon={Pencil}
          title={t("detailsTitle")}
          subtitle={t("detailsSubtitle")}
        >
          <CourseForm mode="edit" course={course} />
        </SectionCard>

        <div className="space-y-4">
          <SummaryLink
            href={`${base}/materials`}
            icon={FileText}
            count={course.materials.length}
            title={t("cards.materials.title")}
            body={t("cards.materials.body")}
          />
          <SummaryLink
            href={`${base}/quizzes`}
            icon={CircleHelp}
            count={course.quizCount}
            title={t("cards.quizzes.title")}
            body={t("cards.quizzes.body")}
          />
          <SummaryLink
            href={`${base}/students`}
            icon={Users}
            count={course.studentCount}
            title={t("cards.students.title")}
            body={t("cards.students.body")}
          />
          <DangerCard course={course} />
        </div>
      </div>
    </div>
  );
}

function SummaryLink({ href, icon: Icon, count, title, body }) {
  return (
    <Link
      href={href}
      className="group shadow-soft hover:shadow-lifted flex items-center gap-4 rounded-[2rem] border border-border bg-paper-raised p-4 transition-shadow"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="font-display text-lg text-ink tabular-nums">
            {count}
          </span>
          <span className="text-base font-semibold text-ink">{title}</span>
        </span>
        <span className="block text-xs text-ink-muted">{body}</span>
      </span>
      <ArrowLeft
        className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </Link>
  );
}

function DangerCard({ course }) {
  const t = useTranslations("Courses");
  const tOverview = useTranslations("CourseOverview");
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(deleteCourseAction, {});
  const hasStudents = course.studentCount > 0;

  return (
    <section
      aria-labelledby="danger-heading"
      className="rounded-[2rem] border border-danger/20 bg-danger/5 p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger">
          <TriangleAlert className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id="danger-heading"
            className="text-base font-semibold text-danger"
          >
            {tOverview("dangerZone")}
          </h2>

          {hasStudents ? (
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              {t("detail.dangerHasStudents", { count: course.studentCount })}
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {t("detail.dangerBody")}
              </p>
              {state?.error ? (
                <div className="mt-3">
                  <FormAlert error={state.error} />
                </div>
              ) : null}
              {confirming ? (
                <form action={formAction} className="mt-4 flex flex-wrap gap-2">
                  <input type="hidden" name="courseId" value={course.id} />
                  <button
                    type="submit"
                    disabled={pending}
                    autoFocus
                    className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-danger px-4 text-sm font-medium text-danger-foreground disabled:opacity-60"
                  >
                    {pending ? (
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : null}
                    {t("detail.confirmDelete")}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setConfirming(false)}
                    className={cx(btnSecondary, "h-9")}
                  >
                    {t("form.cancel")}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="mt-4 inline-flex h-9 items-center rounded-[10px] bg-danger px-4 text-sm font-medium text-danger-foreground transition-opacity hover:opacity-90"
                >
                  {t("detail.delete")}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
