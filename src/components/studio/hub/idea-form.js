"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Languages, Lightbulb, Loader2, Wand2 } from "lucide-react";
import { createStudioProjectAction } from "@/app/dashboard/studio/actions";
import { IntakeFields, ReasonAlert } from "@/components/studio/brief/intake-fields";
import arBrief from "@/lib/i18n/messages/studio/ar/brief.json";
import enBrief from "@/lib/i18n/messages/studio/en/brief.json";
import { cx } from "@/components/courses/ui";
import { LANGUAGES, LEVELS } from "@/lib/studio/schemas";

/**
 * "From an idea": the original Studio start. The idea, audience and target length feed the AI
 * brief and the full syllabus plan; the project opens on its Brief tab.
 */
export function IdeaForm({ configured }) {
  const t = useTranslations("Studio.brief");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(createStudioProjectAction, {});
  // null = follow the interface language until the instructor picks one.
  const [values, setValues] = useState(() => ({
    idea: "",
    language: null,
    audience: "",
    level: "beginner",
    targetHours: "",
  }));
  const shown = {
    ...values,
    language: values.language ?? (locale === "en" ? "en" : "ar"),
  };
  // Example ideas in the COURSE language (not the interface language).
  const examples = readExamples(shown.language);
  const pickLanguage = (language) =>
    setValues((v) => (v.language === language ? v : { ...v, language, idea: "", audience: "" }));
  const errors = state.fields ?? {};

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-sm font-semibold text-ink">{t("hub.form.languageTitle")}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {LANGUAGES.map((lang) => {
            const active = shown.language === lang;
            return (
              <label
                key={lang}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  active ? "border-ink bg-ink text-paper" : "border-border bg-paper hover:border-ink/40",
                  pending && "cursor-not-allowed opacity-60",
                )}
              >
                <input
                  type="radio"
                  name="course-language"
                  value={lang}
                  checked={active}
                  onChange={() => pickLanguage(lang)}
                  disabled={pending}
                  className="sr-only"
                />
                <Languages className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="block text-sm font-semibold">{t(`hub.form.languages.${lang}.name`)}</span>
                  <span className={cx("mt-0.5 block text-xs leading-relaxed", active ? "text-paper/80" : "text-ink-muted")}>
                    {t(`hub.form.languages.${lang}.hint`)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-muted uppercase">
          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
          {t("hub.examples.title")}
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {examples.map((ex) => (
            <li key={ex.label}>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  setValues((v) => ({
                    ...v,
                    idea: ex.idea,
                    audience: ex.audience,
                    level: LEVELS.includes(ex.level) ? ex.level : v.level,
                    targetHours: ex.hours ? String(ex.hours) : v.targetHours,
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-paper px-3 py-1.5 text-start text-xs font-medium text-ink-soft transition-colors hover:border-primary/40 hover:bg-primary-soft/50 hover:text-ink disabled:opacity-50"
              >
                {ex.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <form action={formAction} className="space-y-6">
        <IntakeFields
          values={shown}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          errors={errors}
          disabled={pending}
          hideLanguage
        />
        <ReasonAlert
          // Field problems are shown next to the fields; anything else gets the banner.
          reason={state.error === "invalid" && Object.keys(errors).length ? null : (state.error ?? null)}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
            {configured ? t("hub.form.next") : t("hub.form.nextNotConfigured")}
          </p>
          <button
            type="submit"
            disabled={pending || !values.idea.trim()}
            className="shadow-soft inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
            {pending ? t("hub.form.submitting") : t("hub.form.submit")}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Example ideas written in the course language, tolerating a missing/odd value. */
function readExamples(language) {
  const raw = (language === "en" ? enBrief : arBrief)?.hub?.examples?.items;
  return Array.isArray(raw) ? raw.filter((e) => e && typeof e.idea === "string") : [];
}
