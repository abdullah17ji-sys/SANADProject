"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
  Star,
} from "lucide-react";
import { submitSurveyAction } from "@/app/dashboard/explore/[courseId]/survey/actions";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  formatDate,
  input,
} from "@/components/courses/ui";
import {
  checkSurveyAnswers,
  RATING_VALUES,
  SURVEY_LIMITS,
} from "@/lib/surveys/validation";

const KNOWN_ERRORS = [
  "not_enrolled",
  "not_found",
  "not_completed",
  "already_submitted",
  "invalid_answers",
  "invalid",
  "unauthenticated",
];

export function StudentSurveyView({ course, survey }) {
  const t = useTranslations("StudentSurvey");
  const coursePath = `/dashboard/explore/${course.id}`;

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
      <Link
        href={coursePath}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("back")}
      </Link>

      <header className="mt-4">
        <p className="text-[13px] text-ink-muted">{course.title}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
          {t("title")}
        </h1>
        <p className="mt-2 flex items-start gap-2 text-[13px] text-ink-soft">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t("anonymous", { min: SURVEY_LIMITS.minResponses })}
        </p>
      </header>

      <div className="mt-6">
        {survey.submittedAt ? (
          <Submitted survey={survey} coursePath={coursePath} />
        ) : !survey.completed ? (
          <section className={cx(card, "flex items-start gap-3")}>
            <Lock
              className="mt-0.5 h-5 w-5 shrink-0 text-ink-faint"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium text-ink">{t("lockedTitle")}</p>
              <p className="mt-1 text-sm text-ink-soft">{t("lockedBody")}</p>
              <Link href={coursePath} className={cx(btnSecondary, "mt-4")}>
                {t("back")}
              </Link>
            </div>
          </section>
        ) : (
          <SurveyForm course={course} survey={survey} />
        )}
      </div>
    </div>
  );
}

function Submitted({ survey, coursePath }) {
  const t = useTranslations("StudentSurvey");
  const locale = useLocale();
  return (
    <section
      className={cx(card, "flex flex-col items-center py-10 text-center")}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-lg font-semibold text-ink">
        {t("thanksTitle")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        {t("submittedOn", { date: formatDate(survey.submittedAt, locale) })}
      </p>
      <Link href={coursePath} className={cx(btnSecondary, "mt-5")}>
        {t("back")}
      </Link>
    </section>
  );
}

function SurveyForm({ course, survey }) {
  const t = useTranslations("StudentSurvey");
  const locale = useLocale();
  const platformQuestions = survey.platformQuestions ?? [];
  const [state, formAction, pending] = useActionState(submitSurveyAction, {});
  const [answers, setAnswers] = useState({});
  const [shownErrors, setShownErrors] = useState({});
  // Server errors stop showing once that question is answered.
  const serverErrors = Object.fromEntries(
    Object.entries(state?.errors ?? {}).filter(
      ([id]) => answers[id] == null || answers[id] === "",
    ),
  );
  const errors = { ...serverErrors, ...shownErrors };

  function set(id, value) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setShownErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function onSubmit(event) {
    // Same check as the server, so missing answers are pointed out right away.
    const { errors: found } = checkSurveyAnswers(
      [...survey.questions, ...platformQuestions],
      answers,
    );
    if (Object.keys(found).length) {
      event.preventDefault();
      setShownErrors(found);
      document
        .getElementById(`sq-${Object.keys(found)[0]}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  return (
    <form
      action={formAction}
      onSubmit={onSubmit}
      noValidate
      className="space-y-4"
    >
      <input type="hidden" name="courseId" value={course.id} />
      <input type="hidden" name="answers" value={JSON.stringify(answers)} />

      <ol className="space-y-4">
        {survey.questions.map((q, i) => (
          <QuestionCard
            key={q.id}
            q={q}
            n={i + 1}
            text={q.text}
            value={answers[q.id]}
            error={errors[q.id]}
            pending={pending}
            onChange={(value) => set(q.id, value)}
          />
        ))}
      </ol>

      {platformQuestions.length ? (
        <section aria-labelledby="platform-section" className="space-y-4 pt-4">
          <div>
            <h2
              id="platform-section"
              className="text-[17px] font-semibold text-ink"
            >
              {t("platformTitle")}
            </h2>
            <p className="mt-1 text-[13px] text-ink-muted">
              {t("platformNote")}
            </p>
          </div>
          <ol className="space-y-4">
            {platformQuestions.map((q, i) => (
              <QuestionCard
                key={q.id}
                q={q}
                n={survey.questions.length + i + 1}
                text={locale === "ar" ? q.textAr : q.textEn}
                value={answers[q.id]}
                error={errors[q.id]}
                pending={pending}
                onChange={(value) => set(q.id, value)}
              />
            ))}
          </ol>
        </section>
      ) : null}

      {state?.error && state.error !== "invalid_answers" ? (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {t(
            "errors." +
              (KNOWN_ERRORS.includes(state.error) ? state.error : "unknown"),
          )}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {pending ? t("submitting") : t("submit")}
        </button>
        <p className="text-[12px] text-ink-muted">{t("onceNote")}</p>
      </div>
    </form>
  );
}

/** One survey question: stars, choices or free text, with its error. */
function QuestionCard({ q, n, text, value, error, pending, onChange }) {
  const t = useTranslations("StudentSurvey");
  const tq = useTranslations("Surveys");
  const required = q.type !== "open_text";
  return (
    <li
      id={`sq-${q.id}`}
      className={cx(card, error ? "ring-2 ring-danger/40" : "")}
    >
      <fieldset disabled={pending}>
        <legend className="w-full">
          <span className="block text-[12px] font-medium text-ink-muted">
            {t("questionN", { n })} · {tq(`types.${q.type}`)}
            {required ? "" : ` · ${t("optional")}`}
          </span>
          <span
            dir="auto"
            className="mt-1 block text-[15px] font-semibold break-words whitespace-pre-line text-ink"
          >
            {text}
            {required ? (
              <span className="text-danger" aria-hidden="true">
                {" "}
                *
              </span>
            ) : null}
          </span>
        </legend>

        {q.type === "rating" ? (
          <div className="mt-4">
            <div className="flex gap-2" role="radiogroup" aria-label={text}>
              {RATING_VALUES.map((star) => {
                const on = Number(value) >= star;
                return (
                  <label
                    key={star}
                    className={cx(
                      "flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border transition-colors",
                      on
                        ? "border-warm bg-warm/15 text-warm"
                        : "border-border text-ink-faint hover:bg-paper-sunken",
                    )}
                  >
                    <input
                      type="radio"
                      name={`r-${q.id}`}
                      value={star}
                      checked={Number(value) === star}
                      onChange={() => onChange(star)}
                      className="sr-only"
                    />
                    <Star
                      className={cx("h-5 w-5", on && "fill-current")}
                      aria-hidden="true"
                    />
                    <span className="sr-only">{t("stars", { n: star })}</span>
                  </label>
                );
              })}
            </div>
            <div className="mt-1.5 flex w-[15rem] justify-between text-[11px] text-ink-muted">
              <span>{t("ratingLow")}</span>
              <span>{t("ratingHigh")}</span>
            </div>
          </div>
        ) : q.type === "multiple_choice" ? (
          <div className="mt-4 space-y-2.5">
            {q.options.map((option, j) => {
              const checked = value === option;
              return (
                <label
                  key={`${q.id}-${j}`}
                  className={cx(
                    "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[15px] transition-colors",
                    checked
                      ? "border-primary bg-primary-soft text-ink"
                      : "border-border text-ink hover:bg-paper-sunken",
                  )}
                >
                  <input
                    type="radio"
                    name={`m-${q.id}`}
                    value={option}
                    checked={checked}
                    onChange={() => onChange(option)}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  <span dir="auto" className="min-w-0 break-words">
                    {option}
                  </span>
                </label>
              );
            })}
          </div>
        ) : (
          <textarea
            dir="auto"
            rows={4}
            maxLength={SURVEY_LIMITS.openTextMax}
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t("openPlaceholder")}
            aria-label={text}
            className={cx(input, "mt-4 py-3")}
          />
        )}

        {error ? (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {t(`fieldErrors.${error === "too_long" ? "too_long" : "required"}`)}
          </p>
        ) : null}
      </fieldset>
    </li>
  );
}
