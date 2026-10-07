"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  addQuestionAction,
  updateQuestionAction,
  deleteQuestionAction,
  reorderQuestionsAction,
  updateQuizAction,
  setQuizStatusAction,
  deleteQuizAction,
} from "@/app/dashboard/courses/[courseId]/quizzes/actions";
import { QuizStatusPill } from "@/app/dashboard/courses/[courseId]/quizzes/quizzes-view";
import { FormAlert } from "@/components/courses/form-alert";
import { SectionCard } from "@/components/courses/section-card";
import {
  btnIcon,
  btnSecondary,
  cx,
  input,
  label,
} from "@/components/courses/ui";
import {
  DIFFICULTIES,
  QUESTION_TYPES,
  QUIZ_LIMITS,
} from "@/lib/quizzes/validation";

const primaryBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-medium text-primary-foreground shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60";

const DIFFICULTY_TONE = {
  easy: "bg-success/15 text-success",
  medium: "bg-warning/15 text-warning",
  hard: "bg-danger/10 text-danger",
};

export function QuizEditor({ courseId, quiz }) {
  const t = useTranslations("Quizzes");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href={`/dashboard/courses/${courseId}/quizzes`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            {t("back")}
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h2 className="font-display text-3xl leading-tight tracking-tight break-words text-ink">
              {t("quizTitle", { title: quiz.title })}
            </h2>
            <QuizStatusPill status={quiz.status} />
          </div>
        </div>
        <QuizActions quiz={quiz} />
      </div>

      <SettingsCard quiz={quiz} />
      <QuestionsCard quiz={quiz} />
      <AddQuestionCard quizId={quiz.id} />
      <AiCard />
    </div>
  );
}

/* ------------------------------------------------------------ publish / delete */

function QuizActions({ quiz }) {
  const t = useTranslations("Quizzes");
  const [state, formAction, pending] = useActionState(setQuizStatusAction, {});
  const [del, delAction, deleting] = useActionState(deleteQuizAction, {});
  const [confirming, setConfirming] = useState(false);
  const next = quiz.status === "published" ? "draft" : "published";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={formAction}>
        <input type="hidden" name="quizId" value={quiz.id} />
        <button
          type="submit"
          name="status"
          value={next}
          disabled={pending}
          className={cx(
            "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-60",
            next === "published"
              ? "bg-ink text-paper hover:opacity-90"
              : "bg-paper-sunken text-ink-soft hover:text-ink",
          )}
        >
          {pending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : null}
          {next === "published" ? t("publish") : t("unpublish")}
        </button>
      </form>

      {confirming ? (
        <form action={delAction} className="flex items-center gap-2">
          <input type="hidden" name="quizId" value={quiz.id} />
          <button
            type="submit"
            disabled={deleting}
            autoFocus
            className="inline-flex h-9 items-center gap-2 rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground disabled:opacity-60"
          >
            {deleting ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : null}
            {t("confirmDelete")}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className={cx(btnSecondary, "h-9 rounded-full")}
          >
            {t("cancel")}
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-sm font-medium text-danger transition-colors hover:bg-danger/5"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t("delete")}
        </button>
      )}

      {state?.error || del?.error ? (
        <div className="basis-full">
          <FormAlert error={state?.error ?? del?.error} />
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------- settings */

function SettingsCard({ quiz }) {
  const t = useTranslations("Quizzes");
  const [state, formAction, pending] = useActionState(updateQuizAction, {});
  const [hiddenSaveAt, setHiddenSaveAt] = useState(null);
  const showSaved = Boolean(state?.savedAt) && hiddenSaveAt !== state.savedAt;

  useEffect(() => {
    if (!state?.savedAt) return;
    const savedAt = state.savedAt;
    const id = setTimeout(() => setHiddenSaveAt(savedAt), 2500);
    return () => clearTimeout(id);
  }, [state?.savedAt]);

  const values = state?.values ?? {
    title: quiz.title,
    duration: quiz.durationMinutes == null ? "" : String(quiz.durationMinutes),
  };
  const err = (name) =>
    state?.fields?.[name] ? t(`fields.${state.fields[name]}`) : null;

  return (
    <SectionCard icon={Settings2} title={t("settingsTitle")}>
      <form
        key={state?.savedAt ?? (state?.error ? "err" : "init")}
        action={formAction}
        noValidate
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
      >
        <input type="hidden" name="quizId" value={quiz.id} />
        <div>
          <label htmlFor="settings-title" className={label}>
            {t("titleLabel")}
          </label>
          <input
            id="settings-title"
            name="title"
            required
            maxLength={QUIZ_LIMITS.titleMax}
            defaultValue={values.title}
            aria-invalid={err("title") ? true : undefined}
            className={cx(input, "h-10")}
          />
          {err("title") ? (
            <p className="mt-1.5 text-[13px] text-danger">{err("title")}</p>
          ) : null}
        </div>
        <div>
          <label htmlFor="settings-duration" className={label}>
            {t("durationLabel")}
          </label>
          <input
            id="settings-duration"
            name="duration"
            type="number"
            inputMode="numeric"
            min={1}
            max={QUIZ_LIMITS.durationMax}
            defaultValue={values.duration}
            placeholder={t("optional")}
            aria-invalid={err("duration") ? true : undefined}
            className={cx(input, "h-10")}
          />
          {err("duration") ? (
            <p className="mt-1.5 text-[13px] text-danger">{err("duration")}</p>
          ) : null}
        </div>
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {showSaved ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
          {showSaved ? t("saved") : t("saveSettings")}
        </button>
        {state?.error && !state?.fields ? (
          <div className="sm:col-span-3">
            <FormAlert error={state.error} />
          </div>
        ) : null}
      </form>
    </SectionCard>
  );
}

/* ------------------------------------------------------------------- questions */

function QuestionsCard({ quiz }) {
  const t = useTranslations("Quizzes");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const questions = quiz.questions;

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
    run(() => reorderQuestionsAction(quiz.id, ids));
  }

  return (
    <SectionCard
      title={t("questionsTitle", { count: questions.length })}
      subtitle={t("questionsSubtitle")}
    >
      {error ? (
        <div className="mb-4">
          <FormAlert error={error} />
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
                  quizId={quiz.id}
                  question={q}
                  onDone={() => setEditingId(null)}
                />
              ) : (
                <QuestionRow
                  q={q}
                  index={i}
                  last={i === questions.length - 1}
                  busy={pending}
                  confirming={confirmId === q.id}
                  onMove={(d) => move(i, d)}
                  onEdit={() => setEditingId(q.id)}
                  onAskDelete={() => setConfirmId(q.id)}
                  onCancelDelete={() => setConfirmId(null)}
                  onDelete={() => {
                    setConfirmId(null);
                    run(() => deleteQuestionAction(q.id));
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
  confirming,
  onMove,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onDelete,
}) {
  const t = useTranslations("Quizzes");

  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="text-ink-muted">#{index + 1}</span>
          <span className="rounded-full bg-paper-raised px-2 py-0.5 text-ink-soft ring-1 ring-border">
            {t(`types.${q.type}`)}
          </span>
          <span
            className={cx(
              "rounded-full px-2 py-0.5",
              DIFFICULTY_TONE[q.difficulty],
            )}
          >
            {t(`difficulty.${q.difficulty}`)}
          </span>
        </div>
        <p className="mt-2 text-[15px] font-medium break-words whitespace-pre-line text-ink">
          {q.text}
        </p>

        {q.type === "mcq" ? (
          <ul className="mt-3 space-y-1.5">
            {q.options.map((o) => (
              <li
                key={o}
                className={cx(
                  "flex items-center gap-2 text-sm",
                  o === q.answer
                    ? "font-semibold text-success"
                    : "text-ink-soft",
                )}
              >
                {o === q.answer ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="break-words">{o}</span>
                {o === q.answer ? (
                  <span className="sr-only">{t("correct")}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-soft">
            <span className="font-semibold text-success">
              {t("expectedAnswer")}:
            </span>{" "}
            {q.answer}
          </p>
        )}
      </div>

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
    </div>
  );
}

/* ---------------------------------------------------------------- question form */

function AddQuestionCard({ quizId }) {
  const t = useTranslations("Quizzes");
  return (
    <SectionCard icon={Plus} title={t("addQuestionTitle")}>
      <QuestionForm quizId={quizId} />
    </SectionCard>
  );
}

const EMPTY_OPTIONS = ["", ""];

/** Add (no `question`) or edit (with `question`). Fields are controlled, so a failed save keeps everything typed. */
function QuestionForm({ quizId, question = null, onDone }) {
  const t = useTranslations("Quizzes");
  const isEdit = Boolean(question);
  const [state, formAction, pending] = useActionState(
    isEdit ? updateQuestionAction : addQuestionAction,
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

  // A new key after a successful add remounts the fields empty.
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <input type="hidden" name="quizId" value={quizId} />
      {isEdit ? (
        <input type="hidden" name="questionId" value={question.id} />
      ) : null}
      <QuestionFields
        key={state?.savedAt ?? "form"}
        initial={state?.values ?? initialValues(question)}
        errors={state?.fields}
        pending={pending}
      />
      {state?.error && !state?.fields ? (
        <FormAlert error={state.error} />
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

function initialValues(q) {
  if (!q)
    return {
      type: "mcq",
      difficulty: "medium",
      text: "",
      options: EMPTY_OPTIONS,
      correctIndex: "",
      answer: "",
    };
  return {
    type: q.type,
    difficulty: q.difficulty,
    text: q.text,
    options: q.type === "mcq" && q.options.length ? q.options : EMPTY_OPTIONS,
    correctIndex: q.type === "mcq" ? String(q.options.indexOf(q.answer)) : "",
    answer: q.type === "mcq" ? "" : q.answer,
  };
}

function QuestionFields({ initial, errors, pending }) {
  const t = useTranslations("Quizzes");
  const [type, setType] = useState(initial.type);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [text, setText] = useState(initial.text);
  const [options, setOptions] = useState(
    initial.options.length ? initial.options : EMPTY_OPTIONS,
  );
  const [correct, setCorrect] = useState(initial.correctIndex);
  const [answer, setAnswer] = useState(initial.answer);
  const err = (name) => (errors?.[name] ? t(`fields.${errors[name]}`) : null);
  const select = cx(input, "h-10");

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label}>
            {t("typeLabel")}
            <select
              name="type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              disabled={pending}
              className={cx(select, "mt-1.5")}
            >
              {QUESTION_TYPES.map((v) => (
                <option key={v} value={v}>
                  {t(`types.${v}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <label className={label}>
            {t("difficultyLabel")}
            <select
              name="difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              disabled={pending}
              className={cx(select, "mt-1.5")}
            >
              {DIFFICULTIES.map((v) => (
                <option key={v} value={v}>
                  {t(`difficulty.${v}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div>
        <label htmlFor="question-text" className={label}>
          {t("textLabel")}
        </label>
        <textarea
          id="question-text"
          name="text"
          rows={3}
          maxLength={QUIZ_LIMITS.questionMax}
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

      {type === "mcq" ? (
        <fieldset className="space-y-2">
          <legend className={label}>{t("optionsLabel")}</legend>
          <p className="text-[12px] text-ink-muted">{t("optionsHint")}</p>
          {options.map((value, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="radio"
                name="correctIndex"
                value={i}
                checked={correct === String(i)}
                onChange={() => setCorrect(String(i))}
                disabled={pending}
                aria-label={t("markCorrect", { n: i + 1 })}
                className="h-4 w-4 shrink-0 accent-success"
              />
              <input
                name="options"
                value={value}
                onChange={(e) =>
                  setOptions((prev) =>
                    prev.map((o, j) => (j === i ? e.target.value : o)),
                  )
                }
                maxLength={QUIZ_LIMITS.optionMax}
                disabled={pending}
                placeholder={t("optionPlaceholder", { n: i + 1 })}
                className={cx(input, "h-10")}
              />
              <button
                type="button"
                onClick={() => {
                  setOptions((prev) => prev.filter((_, j) => j !== i));
                  setCorrect((c) =>
                    c === String(i)
                      ? ""
                      : c !== "" && Number(c) > i
                        ? String(Number(c) - 1)
                        : c,
                  );
                }}
                disabled={pending || options.length <= QUIZ_LIMITS.optionsMin}
                aria-label={t("removeOption")}
                className={btnIcon}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
          {options.length < QUIZ_LIMITS.optionsMax ? (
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
          {errors?.answer ? (
            <p className="text-[13px] text-danger">
              {t("fields.answer_not_in_options")}
            </p>
          ) : null}
        </fieldset>
      ) : (
        <div>
          <label htmlFor="question-answer" className={label}>
            {t("expectedAnswer")}
          </label>
          <input
            id="question-answer"
            name="answer"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            maxLength={QUIZ_LIMITS.answerMax}
            disabled={pending}
            aria-invalid={err("answer") ? true : undefined}
            className={cx(input, "h-10")}
          />
          {err("answer") ? (
            <p className="mt-1.5 text-[13px] text-danger">{err("answer")}</p>
          ) : null}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------------- AI */

function AiCard() {
  const t = useTranslations("Quizzes");
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-[2rem] border border-dashed border-border bg-paper-raised p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-warm-50 text-warm-800">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold text-ink">{t("aiTitle")}</p>
          <p className="text-xs text-ink-muted">{t("aiBody")}</p>
        </div>
      </div>
      <span className="rounded-full bg-paper-sunken px-3 py-1 text-xs font-medium text-ink-faint">
        {t("soon")}
      </span>
    </div>
  );
}
