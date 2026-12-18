"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  CircleHelp,
  FileText,
  Loader2,
  TriangleAlert,
  Users,
} from "lucide-react";
import { deleteCourseAction } from "@/app/dashboard/courses/actions";
import { CourseForm } from "@/components/courses/course-form";
import { AcademyNotices } from "@/components/courses/academy-cards";
import { FormAlert } from "@/components/courses/form-alert";
import { SectionCard } from "@/components/courses/section-card";
import { btnSecondary } from "@/components/courses/ui";

export function CourseOverviewView({ course }) {
  const t = useTranslations("CourseOverview");
  const base = `/dashboard/courses/${course.id}`;

  return (
    <div className="space-y-6">
      {course.academy ? <AcademyNotices academy={course.academy} /> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard title={t("detailsTitle")} subtitle={t("detailsSubtitle")}>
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
      className="group flex items-center gap-4 rounded-3xl border border-border bg-paper-raised p-5 transition-colors hover:border-border-strong"
    >
      <span className="text-5xl font-light text-ink tabular-nums rtl:font-normal">
        {count}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-lg font-bold text-ink">
          <Icon className="h-5 w-5 text-gold-text" aria-hidden="true" />
          {title}
        </span>
        <span className="block text-sm text-ink-soft">{body}</span>
      </span>
      <ArrowRight
        className="h-5 w-5 shrink-0 text-ink transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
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
      className="rounded-3xl border border-danger/30 bg-danger/5 p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger">
          <TriangleAlert className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="danger-heading" className="text-lg font-bold text-danger">
            {tOverview("dangerZone")}
          </h2>

          {hasStudents ? (
            <p className="mt-2 text-base text-ink-soft">
              {t("detail.dangerHasStudents", { count: course.studentCount })}
            </p>
          ) : (
            <>
              <p className="mt-2 text-base text-ink-soft">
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
                    className="btn-danger"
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
                    className={btnSecondary}
                  >
                    {t("form.cancel")}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="btn-danger mt-4"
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
