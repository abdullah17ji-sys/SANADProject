"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { cx, input, label } from "@/components/courses/ui";
import { LANGUAGES, LEVELS } from "@/lib/studio/schemas";

/**
 * The idea + inputs of a Studio project (idea, language, audience, level, target hours).
 * Controlled, and every control also carries a `name` so it can sit inside a <form action>.
 *
 * @param {{
 *   values: { idea: string, language: string, audience: string, level: string, targetHours: string },
 *   onChange: (patch: object) => void,
 *   errors?: Record<string, string>,
 *   disabled?: boolean,
 *   ideaRows?: number,
 *   compact?: boolean,
 *   hideLanguage?: boolean,   // the hub asks for the language separately, up front
 * }} props
 */
export function IntakeFields({
  values,
  onChange,
  errors = {},
  disabled = false,
  ideaRows = 5,
  compact = false,
  hideLanguage = false,
}) {
  const t = useTranslations("Studio.brief");
  const id = useId();
  const fieldError = (key) =>
    errors[key] ? (
      <p
        id={`${id}-${key}-error`}
        className="mt-1.5 text-xs font-medium text-danger"
      >
        {t(`fieldErrors.${errors[key]}`)}
      </p>
    ) : null;
  const describedBy = (key, hint) =>
    [errors[key] && `${id}-${key}-error`, hint && `${id}-${key}-hint`]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor={`${id}-idea`} className={label}>
          {t("intake.idea")}
        </label>
        <textarea
          id={`${id}-idea`}
          name="idea"
          required
          maxLength={4000}
          rows={ideaRows}
          dir="auto"
          value={values.idea}
          onChange={(e) => onChange({ idea: e.target.value })}
          disabled={disabled}
          placeholder={t("intake.ideaPlaceholder")}
          aria-invalid={errors.idea ? true : undefined}
          aria-describedby={describedBy("idea", true)}
          className={cx(input, "resize-y py-3 leading-relaxed")}
        />
        <div className="mt-1.5 flex items-start justify-between gap-3 text-xs text-ink-muted">
          <p id={`${id}-idea-hint`}>{t("intake.ideaHint")}</p>
          <span className="shrink-0 tabular-nums" aria-hidden="true">
            {values.idea.length}/4000
          </span>
        </div>
        {fieldError("idea")}
      </div>

      <div
        className={cx(
          "grid gap-4",
          compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3",
        )}
      >
        {hideLanguage ? (
          <input type="hidden" name="language" value={values.language} />
        ) : (
          <fieldset>
            <legend className={label}>{t("intake.language")}</legend>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-paper p-1">
              {LANGUAGES.map((lang) => (
                <label
                  key={lang}
                  className={cx(
                    "flex h-8 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    values.language === lang
                      ? "bg-ink text-paper"
                      : "text-ink-soft hover:text-ink",
                    disabled && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="language"
                    value={lang}
                    checked={values.language === lang}
                    onChange={() => onChange({ language: lang })}
                    disabled={disabled}
                    className="sr-only"
                  />
                  {t(`intake.languages.${lang}`)}
                </label>
              ))}
            </div>
            {fieldError("language")}
          </fieldset>
        )}

        <div>
          <label htmlFor={`${id}-level`} className={label}>
            {t("intake.level")}
          </label>
          <select
            id={`${id}-level`}
            name="level"
            value={values.level}
            onChange={(e) => onChange({ level: e.target.value })}
            disabled={disabled}
            aria-invalid={errors.level ? true : undefined}
            className={cx(input, "h-10")}
          >
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {t(`levels.${level}`)}
              </option>
            ))}
          </select>
          {fieldError("level")}
        </div>

        <div>
          <label htmlFor={`${id}-hours`} className={label}>
            {t("intake.targetHours")}
          </label>
          <div className="relative">
            <input
              id={`${id}-hours`}
              name="targetHours"
              type="number"
              inputMode="decimal"
              min={0.5}
              max={100}
              step={0.5}
              value={values.targetHours}
              onChange={(e) => onChange({ targetHours: e.target.value })}
              disabled={disabled}
              placeholder={t("intake.targetHoursPlaceholder")}
              aria-invalid={errors.targetHours ? true : undefined}
              aria-describedby={describedBy("targetHours", false)}
              className={cx(input, "h-10 pe-14")}
            />
            <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-ink-muted">
              {t("intake.hoursUnit")}
            </span>
          </div>
          {fieldError("targetHours")}
        </div>

        <div
          className={compact ? "sm:col-span-2" : "sm:col-span-2 lg:col-span-3"}
        >
          <label htmlFor={`${id}-audience`} className={label}>
            {t("intake.audience")}{" "}
            <span className="font-normal text-ink-muted">
              {t("intake.optional")}
            </span>
          </label>
          <input
            id={`${id}-audience`}
            name="audience"
            maxLength={500}
            dir="auto"
            value={values.audience}
            onChange={(e) => onChange({ audience: e.target.value })}
            disabled={disabled}
            placeholder={t("intake.audiencePlaceholder")}
            aria-invalid={errors.audience ? true : undefined}
            aria-describedby={describedBy("audience", false)}
            className={cx(input, "h-10")}
          />
          {fieldError("audience")}
        </div>
      </div>
    </div>
  );
}

/** Friendly, announced error for a service reason (see BRIEF_REASONS). */
export function ReasonAlert({ reason, className }) {
  const t = useTranslations("Studio.brief");
  if (!reason) return null;
  return (
    <div
      role="alert"
      className={cx(
        "rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm leading-relaxed text-danger",
        className,
      )}
    >
      {t(`errors.${reason}`)}
    </div>
  );
}

/** Shown when OPENROUTER_API_KEY is missing: the Studio still works, generation is disabled. */
export function NotConfiguredNotice() {
  const t = useTranslations("Studio.brief");
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4">
      <AlertTriangle
        className="mt-0.5 h-5 w-5 shrink-0 text-warning"
        aria-hidden="true"
      />
      <div>
        <p className="text-sm font-semibold text-ink">
          {t("notConfigured.title")}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          {t("notConfigured.body")}
        </p>
      </div>
    </div>
  );
}
