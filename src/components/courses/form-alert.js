"use client";

import { useTranslations } from "next-intl";

/** Announced to screen readers; one place that maps error codes to text. */
export function FormAlert({ error }) {
  const t = useTranslations("Courses");
  if (!error) return null;
  const known = [
    "invalid",
    "unauthenticated",
    "forbidden",
    "not_found",
    "has_students",
    "invalid_transition",
    "stale",
    "no_questions",
  ];
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {t("errors." + (known.includes(error) ? error : "unknown"))}
    </div>
  );
}
