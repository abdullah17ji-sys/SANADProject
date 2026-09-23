"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Loader2, Users, Building2 } from "lucide-react";
import { setCourseStatusAction, deleteCourseAction } from "@/app/dashboard/courses/actions";
import { CourseForm } from "@/components/courses/course-form";
import { StatusBadge } from "@/components/courses/status-badge";
import { AcademyNotices } from "@/components/courses/academy-cards";
import { MaterialsManager } from "@/components/courses/materials-manager";
import { FormAlert } from "@/components/courses/form-alert";
import { btnDanger, btnPrimary, btnSecondary, card, cx } from "@/components/courses/ui";

export function CourseDetailView({ course }) {
  const t = useTranslations("Courses");
  const materialsKey = course.materials.map((m) => `${m.id}:${m.order}`).join("|");

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
      <Link
        href="/dashboard/courses"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("detail.back")}
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-ink">{course.title}</h1>
        <StatusBadge status={course.status} />
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
        {course.academy ? (
          <span className="inline-flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            {course.academy.name}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {t("list.students", { count: course.studentCount })}
        </span>
      </p>

      {course.academy ? (
        <div className="mt-5 space-y-3">
          <AcademyNotices academy={course.academy} />
        </div>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section aria-labelledby="materials-heading" className={card}>
            <MaterialsManager key={materialsKey} courseId={course.id} materials={course.materials} />
          </section>

          <section aria-labelledby="details-heading" className={card}>
            <h2 id="details-heading" className="mb-5 text-base font-semibold text-ink">
              {t("detail.detailsTitle")}
            </h2>
            <CourseForm mode="edit" course={course} />
          </section>
        </div>

        <div className="space-y-6">
          <StatusCard course={course} />
          <DangerCard course={course} />
        </div>
      </div>
    </div>
  );
}

function StatusCard({ course }) {
  const t = useTranslations("Courses");
  const [state, formAction, pending] = useActionState(setCourseStatusAction, {});
  const hasStudents = course.studentCount > 0;

  const actions = {
    draft: [{ to: "published", label: t("detail.publish"), primary: true }],
    published: [
      { to: "archived", label: t("detail.archive") },
      { to: "draft", label: t("detail.unpublish"), disabled: hasStudents },
    ],
    archived: [{ to: "published", label: t("detail.unarchive"), primary: true }],
  }[course.status];

  return (
    <section aria-labelledby="status-heading" className={card}>
      <h2 id="status-heading" className="text-base font-semibold text-ink">
        {t("detail.statusTitle")}
      </h2>
      <div className="mt-2">
        <StatusBadge status={course.status} />
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-soft">{t(`detail.statusBody.${course.status}`)}</p>
      {course.status === "published" && course.price > 0 ? (
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{t("detail.paidNote")}</p>
      ) : null}

      {state?.error ? (
        <div className="mt-4">
          <FormAlert error={state.error} />
        </div>
      ) : null}

      <form action={formAction} className="mt-5 flex flex-wrap gap-2">
        <input type="hidden" name="courseId" value={course.id} />
        {actions.map((a) => (
          <button
            key={a.to}
            type="submit"
            name="status"
            value={a.to}
            disabled={pending || a.disabled}
            className={a.primary ? btnPrimary : btnSecondary}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {a.label}
          </button>
        ))}
      </form>
      {course.status === "published" && hasStudents ? (
        <p className="mt-2 text-[12px] text-ink-muted">{t("detail.unpublishBlocked")}</p>
      ) : null}
    </section>
  );
}

function DangerCard({ course }) {
  const t = useTranslations("Courses");
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(deleteCourseAction, {});
  const hasStudents = course.studentCount > 0;

  return (
    <section aria-labelledby="danger-heading" className={cx(card, "border-danger/30")}>
      <h2 id="danger-heading" className="text-base font-semibold text-ink">
        {t("detail.dangerTitle")}
      </h2>

      {hasStudents ? (
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {t("detail.dangerHasStudents", { count: course.studentCount })}
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">{t("detail.dangerBody")}</p>
          {state?.error ? (
            <div className="mt-4">
              <FormAlert error={state.error} />
            </div>
          ) : null}
          {confirming ? (
            <form action={formAction} className="mt-4 flex flex-wrap gap-2">
              <input type="hidden" name="courseId" value={course.id} />
              <button type="submit" disabled={pending} className={btnDanger} autoFocus>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {t("detail.confirmDelete")}
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={btnSecondary}>
                {t("form.cancel")}
              </button>
            </form>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={cx(btnSecondary, "mt-4 text-danger")}>
              {t("detail.delete")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
