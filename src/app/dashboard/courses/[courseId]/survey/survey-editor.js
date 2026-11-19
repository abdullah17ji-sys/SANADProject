"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MessageSquareText,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  addSurveyQuestionAction,
  createSurveyAction,
  deleteSurveyQuestionAction,
  reorderSurveyQuestionsAction,
  setSurveyRequiredAction,
  setSurveyStatusAction,
  summarizeAnswersAction,
  updateSurveyQuestionAction,
} from "@/app/dashboard/courses/[courseId]/survey/actions";
import { SectionCard } from "@/components/courses/section-card";
import {
  btnIcon,
  btnSecondary,
  cx,
  input,
  label,
} from "@/components/courses/ui";
import { SURVEY_LIMITS, SURVEY_QUESTION_TYPES } from "@/lib/surveys/validation";
import { SUMMARY_LIMITS } from "@/lib/surveys/summary";

const primaryBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-medium text-primary-foreground shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60";

const KNOWN_ERRORS = [
  "invalid",
  "unauthenticated",
  "forbidden",
  "not_found",
  "locked",
  "no_questions",
  "stale",
];

function SurveyAlert({ error }) {
  const t = useTranslations("Surveys");
  if (!error) return null;
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {t("errors." + (KNOWN_ERRORS.includes(error) ? error : "unknown"))}
    </div>
  );
}

export function SurveyStatusPill({ status }) {
  const t = useTranslations("Surveys");
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        status === "published"
          ? "bg-success/15 text-success"
          : "bg-paper-sunken text-ink-soft",
      )}
    >
      {t(`status.${status}`)}
    </span>
  );
}

export function SurveyEditor({ courseId, survey }) {
  if (!survey) return <CreateSurveyCard courseId={courseId} />;
  return (
    <div className="space-y-6">
      <SettingsCard courseId={courseId} survey={survey} />
      <ResultsCard survey={survey} />
      <QuestionsCard courseId={courseId} survey={survey} />
      {survey.locked ? null : <AddQuestionCard courseId={courseId} />}
    </div>
  );
}

/* --------------------------------------------------------------- create */

function CreateSurveyCard({ courseId }) {
  const t = useTranslations("Surveys");
  const [state, formAction, pending] = useActionState(createSurveyAction, {});
  return (
    <div className="flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
        <ClipboardList className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-4 text-base font-semibold text-ink">{t("emptyTitle")}</p>
      <p className="mt-1 max-w-md text-sm text-ink-muted">{t("emptyBody")}</p>
      <form action={formAction} className="mt-5 space-y-3">
        <input type="hidden" name="courseId" value={courseId} />
        <SurveyAlert error={state?.error} />
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          {t("create")}
        </button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------- settings */

function SettingsCard({ courseId, survey }) {
  const t = useTranslations("Surveys");
  const [statusState, statusAction, statusPending] = useActionState(
    setSurveyStatusAction,
    {},
  );
  const [reqState, reqAction, reqPending] = useActionState(
    setSurveyRequiredAction,
    {},
  );
  const published = survey.status === "published";

  return (
    <SectionCard
      icon={ClipboardList}
      title={t("title")}
      subtitle={t("subtitle")}
      action={<SurveyStatusPill status={survey.status} />}
    >
      <div className="space-y-4">
        {survey.locked ? (
          <p className="flex items-start gap-2 rounded-xl bg-paper-sunken px-4 py-3 text-sm text-ink-soft">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t("lockedNote")}
          </p>
        ) : null}

        <SurveyAlert error={statusState?.error ?? reqState?.error} />

        <div className="flex flex-wrap items-center gap-3">
          <form action={statusAction}>
            <input type="hidden" name="courseId" value={courseId} />
            <input
              type="hidden"
              name="status"
              value={published ? "draft" : "published"}
            />
            <button
              type="submit"
              disabled={statusPending}
              className={published ? btnSecondary : primaryBtn}
            >
              {statusPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : published ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
              {published ? t("unpublish") : t("publish")}
            </button>
          </form>

          <form action={reqAction} className="flex items-center">
            <input type="hidden" name="courseId" value={courseId} />
            <input
              type="hidden"
              name="isRequired"
              value={survey.isRequired ? "false" : "true"}
            />
            <button
              type="submit"
              disabled={reqPending}
              role="switch"
              aria-checked={survey.isRequired}
              className="inline-flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-sm text-ink hover:bg-paper-sunken disabled:opacity-60"
            >
              <span
                aria-hidden="true"
                className={cx(
                  "relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors",
                  survey.isRequired ? "bg-primary" : "bg-border",
                )}
              >
                <span
                  className={cx(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-paper-raised shadow transition-all",
                    survey.isRequired ? "end-0.5" : "start-0.5",
                  )}
                />
              </span>
              {t("requiredLabel")}
            </button>
          </form>
        </div>
        <p className="text-[12px] text-ink-muted">
          {published ? t("publishedHint") : t("draftHint")}
        </p>
      </div>
    </SectionCard>
  );
}

/* -------------------------------------------------------------- results */

function Bar({ value, max }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-paper-sunken">
      <div
        className="h-full rounded-full bg-warm"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function ResultsCard({ survey }) {
  const t = useTranslations("Surveys");
  const locale = useLocale();
  const { results } = survey;
  const ready = Array.isArray(results.questions);

  return (
    <SectionCard
      icon={BarChart3}
      title={t("resultsTitle")}
      subtitle={t("responses", { count: results.responseCount })}
    >
      {!ready ? (
        <div className="rounded-2xl bg-paper-sunken px-4 py-8 text-center">
          <p className="text-sm font-medium text-ink">
            {t("resultsHidden", {
              count: results.responseCount,
              min: results.minResponses,
            })}
          </p>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-muted">
            {t("privacyNote", { min: results.minResponses })}
          </p>
        </div>
      ) : (
        <>
          <ol className="space-y-5">
            {results.questions.map((q, i) => (
              <ResultItem
                key={q.id}
                q={q}
                n={i + 1}
                text={q.text}
                courseId={survey.courseId}
              />
            ))}
          </ol>
          {results.platformQuestions?.length ? (
            <section className="mt-8" aria-labelledby="platform-results">
              <h3
                id="platform-results"
                className="text-[15px] font-semibold text-ink"
              >
                {t("platformTitle")}
              </h3>
              <p className="mt-1 mb-4 text-[13px] text-ink-muted">
                {t("platformNote")}
              </p>
              <ol className="space-y-5">
                {results.platformQuestions.map((q, i) => (
                  <ResultItem
                    key={q.id}
                    q={q}
                    n={results.questions.length + i + 1}
                    text={locale === "ar" ? q.textAr : q.textEn}
                    courseId={survey.courseId}
                  />
                ))}
              </ol>
            </section>
          ) : null}
        </>
      )}
    </SectionCard>
  );
}

/** FR88: on request, an AI summary and the recurring themes of the open answers. */
function AnswerSummary({ courseId, questionId }) {
  const t = useTranslations("Surveys");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState(null);

  function summarize() {
    startTransition(async () => {
      try {
        setResult(await summarizeAnswersAction(courseId, questionId, locale));
      } catch {
        setResult({ ok: false, reason: "ai_unavailable" });
      }
    });
  }

  if (result?.ok) {
    return (
      <div className="mt-3 rounded-xl bg-primary-soft/60 p-3 ring-1 ring-primary/20">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t("summaryTitle")}
        </p>
        <p dir="auto" className="mt-1.5 text-sm text-ink">
          {result.summary}
        </p>
        {result.themes.length ? (
          <ul
            className="mt-2.5 flex flex-wrap gap-1.5"
            aria-label={t("themesTitle")}
          >
            {result.themes.map((theme, i) => (
              <li
                key={`${theme.label}-${i}`}
                dir="auto"
                className="rounded-full bg-paper-raised px-2.5 py-1 text-[12px] text-ink-soft ring-1 ring-border"
              >
                {theme.label} ·{" "}
                <span className="tabular-nums">
                  {t("themeCount", { count: theme.count })}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-2 text-[11px] text-ink-muted">{t("summaryNote")}</p>
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={summarize}
        disabled={pending}
        className={btnSecondary}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        {pending ? t("summarizing") : t("summarize")}
      </button>
      {result && !result.ok ? (
        <p role="alert" className="text-[13px] text-danger">
          {t(
            `summaryErrors.${
              ["too_few", "hidden", "ai_unavailable"].includes(result.reason)
                ? result.reason
                : "unknown"
            }`,
          )}
        </p>
      ) : null}
    </div>
  );
}

/** One question's totals: rating spread, choice counts, or the open answers. */
function ResultItem({ q, n, text, courseId }) {
  const t = useTranslations("Surveys");
  return (
    <li className="rounded-2xl border border-border bg-paper-sunken/50 p-4">
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
        <span className="text-ink-muted">#{n}</span>
        <span className="rounded-full bg-paper-raised px-2 py-0.5 text-ink-soft ring-1 ring-border">
          {t(`types.${q.type}`)}
        </span>
        <span className="text-ink-muted">
          {t("answered", { count: q.answered })}
        </span>
      </div>
      <p
        dir="auto"
        className="mt-2 text-[15px] font-medium break-words text-ink"
      >
        {text}
      </p>

      {q.type === "rating" ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <p className="flex items-baseline gap-1">
            <span className="text-3xl font-semibold text-ink tabular-nums">
              {q.average ?? "–"}
            </span>
            <span className="text-sm text-ink-muted">/ 5</span>
          </p>
          <ul className="space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => (
              <li
                key={star}
                className="flex items-center gap-2 text-[12px] text-ink-soft"
              >
                <span className="inline-flex w-8 items-center gap-0.5 tabular-nums">
                  {star}
                  <Star className="h-3 w-3" aria-hidden="true" />
                </span>
                <Bar value={q.distribution[star - 1] ?? 0} max={q.answered} />
                <span className="w-6 text-end tabular-nums">
                  {q.distribution[star - 1] ?? 0}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : q.type === "multiple_choice" ? (
        <ul className="mt-3 space-y-2">
          {q.options.map((o, j) => (
            <li key={o} className="text-[13px]">
              <div className="flex items-baseline justify-between gap-3">
                <span className="break-words text-ink">{o}</span>
                <span className="shrink-0 text-ink-muted tabular-nums">
                  {q.counts[j] ?? 0}
                </span>
              </div>
              <div className="mt-1 flex">
                <Bar value={q.counts[j] ?? 0} max={q.answered} />
              </div>
            </li>
          ))}
        </ul>
      ) : q.texts.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">{t("noTexts")}</p>
      ) : (
        <>
          {q.texts.length >= SUMMARY_LIMITS.minTexts ? (
            <AnswerSummary courseId={courseId} questionId={q.id} />
          ) : null}
          <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto">
            {q.texts.map((answer, j) => (
              <li
                key={j}
                dir="auto"
                className="flex gap-2 rounded-xl bg-paper-raised px-3 py-2 text-sm break-words whitespace-pre-line text-ink ring-1 ring-border"
              >
                <MessageSquareText
                  className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint"
                  aria-hidden="true"
                />
                <span className="min-w-0">{answer}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </li>
  );
}

/* ------------------------------------------------------------ questions */

function QuestionsCard({ courseId, survey }) {
  const t = useTranslations("Surveys");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const questions = survey.questions;

  function run(fn) {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result?.error) setError(result.error);
    });
  }

  function move(index, delta) {
    const ids = questions.map((q) => q.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    run(() => reorderSurveyQuestionsAction(courseId, ids));
  }

  return (
    <SectionCard
      title={t("questionsTitle", { count: questions.length })}
      subtitle={survey.locked ? t("lockedShort") : t("questionsSubtitle")}
    >
      {error ? (
        <div className="mb-4">
          <SurveyAlert error={error} />
        </div>
      ) : null}

      {questions.length === 0 ? (
        <p className="rounded-2xl bg-paper-sunken px-4 py-8 text-center text-sm text-ink-muted">
          {t("noQuestions")}
        </p>
      ) : (
        <ol className="space-y-3">
          {questions.map((q, i) => (
            <li
              key={q.id}
              className="rounded-2xl border border-border bg-paper-sunken/50 p-4"
            >
              {editingId === q.id ? (
                <QuestionForm
                  courseId={courseId}
                  question={q}
                  onDone={() => setEditingId(null)}
                />
              ) : (
                <QuestionRow
                  q={q}
                  index={i}
                  last={i === questions.length - 1}
                  busy={pending}
                  locked={survey.locked}
                  confirming={confirmId === q.id}
                  onMove={(d) => move(i, d)}
                  onEdit={() => setEditingId(q.id)}
                  onAskDelete={() => setConfirmId(q.id)}
                  onCancelDelete={() => setConfirmId(null)}
                  onDelete={() => {
                    setConfirmId(null);
                    run(() => deleteSurveyQuestionAction(q.id));
                  }}
                />
              )}
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}

function QuestionRow({
  q,
  index,
  last,
  busy,
  locked,
  confirming,
  onMove,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onDelete,
}) {
  const t = useTranslations("Surveys");

  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="text-ink-muted">#{index + 1}</span>
          <span className="rounded-full bg-paper-raised px-2 py-0.5 text-ink-soft ring-1 ring-border">
            {t(`types.${q.type}`)}
          </span>
        </div>
        <p className="mt-2 text-[15px] font-medium break-words whitespace-pre-line text-ink">
          {q.text}
        </p>
        {q.type === "multiple_choice" ? (
          <ul className="mt-3 space-y-1.5">
            {q.options.map((o) => (
              <li
                key={o}
                className="flex items-center gap-2 text-sm text-ink-soft"
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-border"
                  aria-hidden="true"
                />
                <span className="break-words">{o}</span>
              </li>
            ))}
          </ul>
        ) : q.type === "rating" ? (
          <p className="mt-3 flex items-center gap-1 text-ink-faint">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} className="h-4 w-4" aria-hidden="true" />
            ))}
            <span className="ms-1 text-[12px]">{t("ratingHint")}</span>
          </p>
        ) : null}
      </div>

      {locked ? null : (
        <div className="flex shrink-0 items-center gap-0.5">
          {confirming ? (
            <>
              <button
                type="button"
                onClick={onDelete}
                disabled={busy}
                className="inline-flex h-8 items-center rounded-lg bg-danger px-2.5 text-xs font-semibold text-danger-foreground disabled:opacity-60"
              >
                {t("confirmDelete")}
              </button>
              <button
                type="button"
                onClick={onCancelDelete}
                aria-label={t("cancel")}
                className={btnIcon}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onMove(-1)}
                disabled={busy || index === 0}
                aria-label={t("moveUp")}
                className={btnIcon}
              >
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMove(1)}
                disabled={busy || last}
                aria-label={t("moveDown")}
                className={btnIcon}
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onEdit}
                disabled={busy}
                aria-label={t("edit")}
                className={btnIcon}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onAskDelete}
                disabled={busy}
                aria-label={t("delete")}
                className={cx(btnIcon, "hover:text-danger")}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- question form */

function AddQuestionCard({ courseId }) {
  const t = useTranslations("Surveys");
  return (
    <SectionCard icon={Plus} title={t("addQuestionTitle")}>
      <QuestionForm courseId={courseId} />
    </SectionCard>
  );
}

const EMPTY_OPTIONS = ["", ""];

function initialValues(q) {
  if (!q) return { type: "rating", text: "", options: EMPTY_OPTIONS };
  return {
    type: q.type,
    text: q.text,
    options:
      q.type === "multiple_choice" && q.options.length
        ? q.options
        : EMPTY_OPTIONS,
  };
}

/** Add (no `question`) or edit (with `question`). Fields are controlled, so a failed save keeps everything typed. */
function QuestionForm({ courseId, question = null, onDone }) {
  const t = useTranslations("Surveys");
  const isEdit = Boolean(question);
  const [state, formAction, pending] = useActionState(
    isEdit ? updateSurveyQuestionAction : addSurveyQuestionAction,
    {},
  );
  const [, startTransition] = useTransition();

  // Submitted by hand: React 19 resets a form after a function action, which
  // would snap the controlled fields back to their first value.
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  }

  useEffect(() => {
    if (state?.savedAt && isEdit) onDone?.();
  }, [state?.savedAt, isEdit, onDone]);

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      {isEdit ? (
        <input type="hidden" name="questionId" value={question.id} />
      ) : null}
      <QuestionFields
        key={state?.savedAt ?? "form"}
        initial={state?.values ?? initialValues(question)}
        errors={state?.fields}
        pending={pending}
        idPrefix={isEdit ? question.id : "new"}
      />
      {state?.error && !state?.fields ? (
        <SurveyAlert error={state.error} />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {isEdit ? t("saveQuestion") : t("addQuestion")}
        </button>
        {isEdit ? (
          <button
            type="button"
            onClick={onDone}
            className={cx(btnSecondary, "rounded-[10px]")}
          >
            {t("cancel")}
          </button>
        ) : null}
      </div>
    </form>
  );
}

function QuestionFields({ initial, errors, pending, idPrefix }) {
  const t = useTranslations("Surveys");
  const [type, setType] = useState(initial.type);
  const [text, setText] = useState(initial.text);
  const [options, setOptions] = useState(
    initial.options?.length ? initial.options : EMPTY_OPTIONS,
  );
  const err = (name) => (errors?.[name] ? t(`fields.${errors[name]}`) : null);

  return (
    <>
      <div className="sm:max-w-xs">
        <label className={label}>
          {t("typeLabel")}
          <select
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            disabled={pending}
            className={cx(input, "mt-1.5 h-10")}
          >
            {SURVEY_QUESTION_TYPES.map((v) => (
              <option key={v} value={v}>
                {t(`types.${v}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-survey-text`} className={label}>
          {t("textLabel")}
        </label>
        <textarea
          id={`${idPrefix}-survey-text`}
          name="text"
          rows={2}
          maxLength={SURVEY_LIMITS.textMax}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={pending}
          aria-invalid={err("text") ? true : undefined}
          className={cx(input, "py-2.5")}
        />
        {err("text") ? (
          <p className="mt-1.5 text-[13px] text-danger">{err("text")}</p>
        ) : null}
      </div>

      {type === "multiple_choice" ? (
        <fieldset className="space-y-2">
          <legend className={label}>{t("optionsLabel")}</legend>
          {options.map((value, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                name="options"
                value={value}
                onChange={(e) =>
                  setOptions((prev) =>
                    prev.map((o, j) => (j === i ? e.target.value : o)),
                  )
                }
                maxLength={SURVEY_LIMITS.optionMax}
                disabled={pending}
                placeholder={t("optionPlaceholder", { n: i + 1 })}
                aria-label={t("optionPlaceholder", { n: i + 1 })}
                className={cx(input, "h-10")}
              />
              <button
                type="button"
                onClick={() =>
                  setOptions((prev) => prev.filter((_, j) => j !== i))
                }
                disabled={pending || options.length <= SURVEY_LIMITS.optionsMin}
                aria-label={t("removeOption")}
                className={btnIcon}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
          {options.length < SURVEY_LIMITS.optionsMax ? (
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, ""])}
              disabled={pending}
              className={cx(btnSecondary, "h-9 rounded-[10px]")}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("addOption")}
            </button>
          ) : null}
          {err("options") ? (
            <p className="text-[13px] text-danger">{err("options")}</p>
          ) : null}
        </fieldset>
      ) : type === "rating" ? (
        <p className="text-[13px] text-ink-muted">{t("ratingHint")}</p>
      ) : (
        <p className="text-[13px] text-ink-muted">{t("openTextHint")}</p>
      )}
    </>
  );
}
