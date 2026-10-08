"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { CourseForm } from "@/components/courses/course-form";
import { card, cx } from "@/components/courses/ui";

export function NewCourseView({ academies }) {
  const t = useTranslations("Courses");
  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-8">
      <Link
        href="/dashboard/courses"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("detail.back")}
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">
        {t("form.newTitle")}
      </h1>
      <p className="mt-1 text-sm text-ink-soft">{t("form.newSubtitle")}</p>
      <div className={cx(card, "mt-6")}>
        <CourseForm mode="create" academies={academies} />
      </div>
    </div>
  );
}
