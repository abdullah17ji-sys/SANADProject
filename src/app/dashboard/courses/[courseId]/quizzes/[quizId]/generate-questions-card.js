"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Check, Loader2, Sparkles } from "lucide-react";
import { generateQuestionsAction } from "@/app/dashboard/courses/[courseId]/quizzes/actions";
import { SectionCard } from "@/components/courses/section-card";
import { cx, input, label } from "@/components/courses/ui";
import { DIFFICULTIES, QUESTION_TYPES } from "@/lib/quizzes/validation";
import { GENERATION_LIMITS } from "@/lib/quizzes/generate";

const primaryBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-medium text-primary-foreground shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60";

const KNOWN_ERRORS = new Set([
  "invalid",
  "not_found",
  "not_ready",
  "archived",
  "forbidden",
  "unauthenticated",
  "ai_unavailable",
  "ai_failed",
  "no_valid_questions",
]);

export function GenerateQuestionsCard({ quizId, materials, configured }) {
  const t = useTranslations("Quizzes");
  const [state, formAction, pending] = useActionState(
    generateQuestionsAction,
    {},
  );
  const select = cx(input, "mt-1.5 h-10");
  const disabled = !configured || materials.length === 0;

  return (
    <SectionCard icon={Sparkles} title={t("aiTitle")} subtitle={t("aiBody")}>
      {!configured ? (
        <p className="text-sm text-ink-muted">{t("aiNotConfigured")}</p>
      ) : materials.length === 0 ? (
        <p className="text-sm text-ink-muted">{t("aiNoMaterials")}</p>
      ) : (
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="quizId" value={quizId} />

          <fieldset>
            <legend className={label}>{t("aiMaterials")}</legend>
            <div className="space-y-2">
              {materials.map((m, i) => (
                <label
                  key={m.id}
                  className="flex items-center gap-2 text-sm text-ink"
                >
                  <input
                    type="checkbox"
                    name="materialIds"
                    value={m.id}
                    defaultChecked={i < GENERATION_LIMITS.maxMaterials}
                    disabled={pending}
                  />
                  <span className="min-w-0 break-words">{m.title}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>
              {t("aiCount")}
              <input
                type="number"
                name="count"
                defaultValue={10}
                min={GENERATION_LIMITS.minQuestions}
                max={GENERATION_LIMITS.maxQuestions}
                disabled={pending}
                className={select}
              />
            </label>
            <label className={label}>
              {t("typeLabel")}
              <select
                name="type"
                defaultValue="mixed"
                disabled={pending}
                className={select}
              >
                <option value="mixed">{t("aiMixed")}</option>
                {QUESTION_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {t(`types.${v}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t("difficultyLabel")}
              <select
                name="difficulty"
                defaultValue="mixed"
                disabled={pending}
                className={select}
              >
                <option value="mixed">{t("aiMixed")}</option>
                {DIFFICULTIES.map((v) => (
                  <option key={v} value={v}>
                    {t(`difficulty.${v}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {state?.error ? (
            <div
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              {t(
                `aiErrors.${KNOWN_ERRORS.has(state.error) ? state.error : "unknown"}`,
              )}
            </div>
          ) : null}
          {state?.ok ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm font-medium text-success"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {t("aiAdded", { count: state.added })}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending || disabled}
              className={primaryBtn}
            >
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              {pending ? t("aiGenerating") : t("aiGenerate")}
            </button>
            <p className="text-xs text-ink-muted">{t("aiReviewHint")}</p>
          </div>
        </form>
      )}
    </SectionCard>
  );
}
