"use client";

import { useTranslations } from "next-intl";

const COURSE_ERRORS = [
  "invalid",
  "unauthenticated",
  "forbidden",
  "not_found",
  "has_students",
  "invalid_transition",
  "stale",
  "no_questions",
];

/**
 * Red error box, announced to screen readers. Shows `<namespace>.errors.<code>`
 * when the code is in `known`, otherwise `<namespace>.errors.unknown`.
 */
export function FormAlert({
  error,
  namespace = "Courses",
  known = COURSE_ERRORS,
}) {
  const t = useTranslations(namespace);
  if (!error) return null;
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-lg border-s-4 border-danger bg-danger/10 px-4 py-3 text-base text-ink"
    >
      {t("errors." + (known.includes(error) ? error : "unknown"))}
    </div>
  );
}
