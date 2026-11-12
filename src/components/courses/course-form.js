"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Loader2, Check } from "lucide-react";
import {
  createCourseAction,
  updateCourseAction,
} from "@/app/dashboard/courses/actions";
import { COURSE_LIMITS } from "@/lib/courses/validation";
import { FormAlert } from "@/components/courses/form-alert";
import {
  btnPrimary,
  btnSecondary,
  input,
  label,
  cx,
} from "@/components/courses/ui";

function FieldMessage({ name, error, hint }) {
  if (error) {
    return (
      <p id={`${name}-error`} className="mt-1.5 text-[13px] text-danger">
        {error}
      </p>
    );
  }
  return hint ? (
    <p className="mt-1.5 text-[13px] text-ink-muted">{hint}</p>
  ) : null;
}

/**
 * Create + edit form. The Server Action is the real validator; the HTML
 * attributes here only give faster feedback.
 *
 * React 19 resets a form after its action runs, so the action echoes the
 * submitted values back and we re-seed the fields from them (keyed remount).
 * Otherwise a validation error would wipe everything the instructor typed.
 */
export function CourseForm({ mode, course = null, academies = [] }) {
  const t = useTranslations("Courses");
  const isEdit = mode === "edit";
  const [state, formAction, pending] = useActionState(
    isEdit ? updateCourseAction : createCourseAction,
    {},
  );

  // "Saved" shows for the latest save until its timer hides it (derived, not
  // set inside the effect, so no extra render pass).
  const [hiddenSaveAt, setHiddenSaveAt] = useState(null);
  const showSaved = Boolean(state?.savedAt) && hiddenSaveAt !== state.savedAt;
  useEffect(() => {
    if (!state?.savedAt) return;
    const savedAt = state.savedAt;
    const id = setTimeout(() => setHiddenSaveAt(savedAt), 2500);
    return () => clearTimeout(id);
  }, [state?.savedAt]);

  const values = state?.values ?? {
    academyId: academies[0]?.id ?? "",
    title: course?.title ?? "",
    description: course?.description ?? "",
    category: course?.category ?? "",
    price: course ? String(course.price) : "0",
  };
  const err = (name) =>
    state?.fields?.[name] ? t("fields." + state.fields[name]) : null;
  const aria = (name) =>
    err(name)
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {};
  const alertCode = state?.fields ? "invalid" : (state?.error ?? null);

  return (
    <form
      key={state?.values ? JSON.stringify(state.values) : "initial"}
      action={formAction}
      className="space-y-5"
      noValidate
    >
      {isEdit ? (
        <input type="hidden" name="courseId" value={course.id} />
      ) : null}

      <FormAlert error={alertCode} />

      {!isEdit && academies.length > 1 ? (
        <div>
          <label htmlFor="academyId" className={label}>
            {t("form.academyLabel")}
          </label>
          <select
            id="academyId"
            name="academyId"
            defaultValue={values.academyId}
            disabled={pending}
            className={cx(input, "h-11")}
          >
            {academies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      ) : !isEdit ? (
        <input type="hidden" name="academyId" value={academies[0]?.id ?? ""} />
      ) : null}

      <div>
        <label htmlFor="title" className={label}>
          {t("form.titleLabel")}
        </label>
        <input
          id="title"
          name="title"
          required
          maxLength={COURSE_LIMITS.titleMax}
          defaultValue={values.title}
          placeholder={t("form.titlePlaceholder")}
          disabled={pending}
          className={cx(input, "h-11")}
          {...aria("title")}
        />
        <FieldMessage name="title" error={err("title")} />
      </div>

      <div>
        <label htmlFor="description" className={label}>
          {t("form.descriptionLabel")}
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={COURSE_LIMITS.descriptionMax}
          defaultValue={values.description}
          placeholder={t("form.descriptionPlaceholder")}
          disabled={pending}
          className={cx(input, "resize-y py-2.5 leading-relaxed")}
          {...aria("description")}
        />
        <FieldMessage name="description" error={err("description")} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="category" className={label}>
            {t("form.categoryLabel")}
          </label>
          <input
            id="category"
            name="category"
            maxLength={COURSE_LIMITS.categoryMax}
            defaultValue={values.category}
            placeholder={t("form.categoryPlaceholder")}
            disabled={pending}
            className={cx(input, "h-11")}
            {...aria("category")}
          />
          <FieldMessage name="category" error={err("category")} />
        </div>

        <div>
          <label htmlFor="price" className={label}>
            {t("form.priceLabel")}
          </label>
          <input
            id="price"
            name="price"
            type="number"
            inputMode="decimal"
            min={0}
            max={COURSE_LIMITS.priceMax}
            step="0.01"
            dir="ltr"
            defaultValue={values.price}
            disabled={pending}
            className={cx(input, "h-11 text-start")}
            {...aria("price")}
          />
          <FieldMessage
            name="price"
            error={err("price")}
            hint={t("form.priceHint")}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {isEdit
            ? pending
              ? t("form.saving")
              : t("form.save")
            : pending
              ? t("form.creating")
              : t("form.create")}
        </button>
        {!isEdit ? (
          <Link href="/dashboard/courses" className={btnSecondary}>
            {t("form.cancel")}
          </Link>
        ) : null}
        {showSaved ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-success"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {t("form.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
