"use client";

import { quizPlainText } from "@/components/learning/quiz-text";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CircleDot,
  ListChecks,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ToggleLeft,
  Trash2,
  X,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import {
  DIFFICULTIES,
  MAX_QUESTIONS,
  MCQ_MAX_OPTIONS,
  MCQ_MIN_OPTIONS,
  QUESTION_TYPES,
  blankQuestion,
  changeQuestionType,
  moveItem,
  nextQuestionId,
  removeOption,
  validateQuiz,
} from "@/lib/studio/assessments/quiz-utils";
import {
  DifficultyBadge,
  ReasonAlert,
  fieldInput,
  fieldLabel,
  ghostBtn,
  iconBtn,
  primaryBtn,
  secondaryBtn,
} from "@/components/studio/assessments/parts";

/**
 * Full editor for a quiz (lesson quiz or final exam): title, passing score, questions
 * (type, prompt, options + correct answer, explanation, difficulty, objective), add/remove/
 * reorder. Edits stay local until "Save"; the draft is validated with QuizSchema first.
 *
 * @param {{ quiz: object, language: "ar" | "en", idPrefix?: string,
 *   onSave: (quiz: object) => Promise<{ ok: boolean, reason?: string }>,
 *   onDirtyChange?: (dirty: boolean) => void }} props
 */
export function QuizEditor({ quiz, language, idPrefix = "q", onSave, onDirtyChange }) {
  const t = useTranslations("Studio.assessments.editor");
  const tv = useTranslations("Studio.assessments.validation");
  const [draft, setDraft] = useState(quiz);
  // A new quiz from the server (saved, regenerated) replaces the draft.
  const [source, setSource] = useState(quiz);
  if (source !== quiz) {
    setSource(quiz);
    setDraft(quiz);
  }
  const [open, setOpen] = useState(() => new Set());
  // Once the instructor tried to save an invalid draft, problems are shown live until fixed.
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState(null);
  const [savedAt, setSavedAt] = useState(null);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(quiz), [draft, quiz]);
  const problems = useMemo(() => {
    if (!checking) return null;
    const result = validateQuiz(draft);
    return result.ok ? null : result;
  }, [checking, draft]);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => {
    if (!savedAt) return;
    const id = setTimeout(() => setSavedAt(null), 2500);
    return () => clearTimeout(id);
  }, [savedAt]);

  const questions = draft.questions ?? [];

  const update = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setReason(null);
  };
  const updateQuestion = (index, next) =>
    update({ questions: questions.map((q, i) => (i === index ? next : q)) });

  const toggle = (id) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const addQuestion = (type) => {
    const id = nextQuestionId(questions, idPrefix);
    update({ questions: [...questions, blankQuestion(type, { id, language })] });
    setOpen((prev) => new Set(prev).add(id));
  };

  const save = async () => {
    const result = validateQuiz(draft);
    if (!result.ok) {
      setChecking(true);
      setOpen((prev) => {
        const next = new Set(prev);
        for (const i of Object.keys(result.questionErrors)) next.add(questions[i]?.id);
        return next;
      });
      return;
    }
    setChecking(false);
    setSaving(true);
    setReason(null);
    try {
      const res = await onSave(result.quiz);
      if (res?.ok) setSavedAt(Date.now());
      else setReason(res?.reason ?? "unknown");
    } catch {
      setReason("unknown");
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setDraft(quiz);
    setChecking(false);
    setReason(null);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <div>
          <label htmlFor={`${idPrefix}-title`} className={fieldLabel}>
            {t("titleLabel")}
          </label>
          <input
            id={`${idPrefix}-title`}
            className={cx(fieldInput, "h-11")}
            value={draft.title ?? ""}
            maxLength={200}
            aria-invalid={problems?.quizErrors.includes("field_title") || undefined}
            onChange={(e) => update({ title: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-passing`} className={fieldLabel}>
            {t("passingScore")}
          </label>
          <div className="relative">
            <input
              id={`${idPrefix}-passing`}
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={5}
              className={cx(fieldInput, "h-11 pe-9")}
              value={draft.passingScore ?? 70}
              aria-invalid={problems?.quizErrors.includes("field_passingScore") || undefined}
              onChange={(e) => {
                const n = Math.round(Number(e.target.value));
                update({ passingScore: Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0 });
              }}
            />
            <span className="pointer-events-none absolute inset-y-0 end-3.5 flex items-center text-sm text-ink-muted">
              %
            </span>
          </div>
        </div>
      </div>

      {problems?.quizErrors.length ? (
        <ul className="space-y-1 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">
          {problems.quizErrors.map((code) => (
            <li key={code}>{tv(code in VALIDATION_CODES ? code : "generic")}</li>
          ))}
        </ul>
      ) : null}

      {questions.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-ink-muted">
          {t("empty")}
        </p>
      ) : (
        <ol className="space-y-3">
          {questions.map((q, i) => (
            <QuestionCard
              key={q.id}
              index={i}
              count={questions.length}
              question={q}
              language={language}
              open={open.has(q.id)}
              errors={problems?.questionErrors[i]}
              onToggle={() => toggle(q.id)}
              onChange={(next) => updateQuestion(i, next)}
              onMove={(delta) => update({ questions: moveItem(questions, i, delta) })}
              onRemove={() => update({ questions: questions.filter((_, j) => j !== i) })}
            />
          ))}
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={secondaryBtn}
          disabled={questions.length >= MAX_QUESTIONS}
          onClick={() => addQuestion("mcq")}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addMcq")}
        </button>
        <button
          type="button"
          className={secondaryBtn}
          disabled={questions.length >= MAX_QUESTIONS}
          onClick={() => addQuestion("true_false")}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addTrueFalse")}
        </button>
      </div>

      {problems && !problems.quizErrors.length ? (
        <p role="alert" className="text-sm text-danger">
          {t("fixErrors")}
        </p>
      ) : null}
      <ReasonAlert reason={reason} />

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-full border border-border bg-paper-raised/95 px-4 py-2 shadow-soft backdrop-blur">
        <span className="text-sm text-ink-muted" aria-live="polite">
          {savedAt ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-success">
              <Check className="h-4 w-4" aria-hidden="true" />
              {t("saved")}
            </span>
          ) : dirty ? (
            t("unsaved")
          ) : (
            t("questionsCount", { count: questions.length })
          )}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" className={ghostBtn} disabled={!dirty || saving} onClick={discard}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t("discard")}
          </button>
          <button type="button" className={cx(primaryBtn, "h-9")} disabled={!dirty || saving} onClick={save}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {saving ? t("saving") : t("save")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Codes with their own message in Studio.assessments.validation. */
const VALIDATION_CODES = {
  field_title: 1,
  field_passingScore: 1,
  field_prompt: 1,
  field_options: 1,
  field_answerIndex: 1,
  field_explanation: 1,
  field_difficulty: 1,
  field_objective: 1,
  field_id: 1,
  field_type: 1,
  questions: 1,
  duplicate_id: 1,
  option_count: 1,
  duplicate_options: 1,
};

function QuestionCard({ index, count, question: q, language, open, errors, onToggle, onChange, onMove, onRemove }) {
  const t = useTranslations("Studio.assessments.editor");
  const tt = useTranslations("Studio.assessments.type");
  const td = useTranslations("Studio.assessments.difficulty");
  const tv = useTranslations("Studio.assessments.validation");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const base = `question-${q.id}`;
  const has = (code) => errors?.includes(code) || undefined;
  const TypeIcon = q.type === "true_false" ? ToggleLeft : ListChecks;

  return (
    <li
      className={cx(
        "overflow-hidden rounded-3xl border bg-paper transition-colors",
        errors?.length ? "border-danger/50" : "border-border",
      )}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-paper-sunken text-xs font-semibold text-ink-soft">
          {index + 1}
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`${base}-body`}
          className="min-w-0 flex-1 text-start"
        >
          <span className={cx("block text-sm font-medium text-ink", !open && "line-clamp-2")}>
            {q.prompt ? quizPlainText(q.prompt).split("\n")[0] : <span className="text-ink-faint">{t("untitled")}</span>}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {tt(q.type)}
            </span>
            <DifficultyBadge difficulty={q.difficulty} />
            {errors?.length ? <span className="font-semibold text-danger">{t("hasProblems")}</span> : null}
          </span>
        </button>
        <div className="flex shrink-0 items-center">
          <button type="button" className={iconBtn} disabled={index === 0} onClick={() => onMove(-1)} aria-label={t("moveUp", { n: index + 1 })} title={t("moveUp", { n: index + 1 })}>
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
            aria-label={t("moveDown", { n: index + 1 })}
            title={t("moveDown", { n: index + 1 })}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={iconBtn} onClick={onToggle} aria-label={open ? t("collapse", { n: index + 1 }) : t("expand", { n: index + 1 })}>
            <ChevronDown className={cx("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
          </button>
        </div>
      </div>

      {open ? (
        <div id={`${base}-body`} className="space-y-4 border-t border-border/60 px-4 pt-4 pb-5">
          {errors?.length ? (
            <ul className="space-y-0.5 text-sm text-danger" role="alert">
              {errors.map((code) => (
                <li key={code}>{tv(code in VALIDATION_CODES ? code : "generic")}</li>
              ))}
            </ul>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${base}-type`} className={fieldLabel}>
                {t("type")}
              </label>
              <select
                id={`${base}-type`}
                className={cx(fieldInput, "h-10")}
                value={q.type}
                onChange={(e) => onChange(changeQuestionType(q, e.target.value, language))}
              >
                {QUESTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {tt(type)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${base}-difficulty`} className={fieldLabel}>
                {t("difficulty")}
              </label>
              <select
                id={`${base}-difficulty`}
                className={cx(fieldInput, "h-10")}
                value={q.difficulty}
                onChange={(e) => onChange({ ...q, difficulty: e.target.value })}
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {td(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={`${base}-prompt`} className={fieldLabel}>
              {q.type === "true_false" ? t("statement") : t("prompt")}
            </label>
            <textarea
              id={`${base}-prompt`}
              rows={3}
              maxLength={1000}
              className={fieldInput}
              value={q.prompt}
              aria-invalid={has("field_prompt")}
              placeholder={q.type === "true_false" ? t("statementPlaceholder") : t("promptPlaceholder")}
              onChange={(e) => onChange({ ...q, prompt: e.target.value })}
            />
          </div>

          <fieldset>
            <legend className={fieldLabel}>{q.type === "true_false" ? t("statementIs") : t("options")}</legend>
            {q.type === "true_false" ? (
              <div className="flex flex-wrap gap-2" role="radiogroup">
                {q.options.map((label, oi) => (
                  <button
                    key={oi}
                    type="button"
                    role="radio"
                    aria-checked={q.answerIndex === oi}
                    onClick={() => onChange({ ...q, answerIndex: oi })}
                    className={cx(
                      "inline-flex h-10 min-w-24 items-center justify-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors",
                      q.answerIndex === oi
                        ? "border-success bg-success/15 text-success"
                        : "border-border text-ink-soft hover:bg-paper-sunken",
                    )}
                  >
                    {q.answerIndex === oi ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {q.options.map((option, oi) => {
                  const correct = q.answerIndex === oi;
                  return (
                    <div key={oi} className="flex items-center gap-2">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={correct}
                        aria-label={t("markCorrect", { n: oi + 1 })}
                        title={correct ? t("correct") : t("markCorrect", { n: oi + 1 })}
                        onClick={() => onChange({ ...q, answerIndex: oi })}
                        className={cx(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors",
                          correct
                            ? "border-success bg-success text-paper"
                            : "border-border text-ink-faint hover:border-ink-muted hover:text-ink-soft",
                        )}
                      >
                        {correct ? <Check className="h-4 w-4" aria-hidden="true" /> : <CircleDot className="h-4 w-4" aria-hidden="true" />}
                      </button>
                      <input
                        className={cx(fieldInput, "h-10", correct && "border-success/60")}
                        value={option}
                        maxLength={400}
                        aria-label={t("optionN", { n: oi + 1 })}
                        placeholder={t("optionN", { n: oi + 1 })}
                        aria-invalid={has("field_options") || has("duplicate_options")}
                        onChange={(e) =>
                          onChange({ ...q, options: q.options.map((o, j) => (j === oi ? e.target.value : o)) })
                        }
                      />
                      <button
                        type="button"
                        className={iconBtn}
                        disabled={q.options.length <= MCQ_MIN_OPTIONS}
                        onClick={() => onChange(removeOption(q, oi))}
                        aria-label={t("removeOption", { n: oi + 1 })}
                        title={t("removeOption", { n: oi + 1 })}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
                {q.options.length < MCQ_MAX_OPTIONS ? (
                  <button
                    type="button"
                    className={cx(ghostBtn, "ms-11")}
                    onClick={() => onChange({ ...q, options: [...q.options, ""] })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {t("addOption")}
                  </button>
                ) : null}
                <p className="ms-11 text-xs text-ink-muted">{t("optionsHint")}</p>
              </div>
            )}
          </fieldset>

          <div>
            <label htmlFor={`${base}-explanation`} className={fieldLabel}>
              {t("explanation")}
            </label>
            <textarea
              id={`${base}-explanation`}
              rows={3}
              maxLength={1500}
              className={fieldInput}
              value={q.explanation}
              aria-invalid={has("field_explanation")}
              placeholder={t("explanationPlaceholder")}
              onChange={(e) => onChange({ ...q, explanation: e.target.value })}
            />
          </div>

          <div>
            <label htmlFor={`${base}-objective`} className={fieldLabel}>
              {t("objective")}
            </label>
            <input
              id={`${base}-objective`}
              className={cx(fieldInput, "h-10")}
              value={q.objective ?? ""}
              maxLength={300}
              placeholder={t("objectivePlaceholder")}
              onChange={(e) => onChange({ ...q, objective: e.target.value })}
            />
          </div>

          <div className="flex justify-end">
            {confirmRemove ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-ink-soft">{t("confirmRemove")}</span>
                <button
                  type="button"
                  autoFocus
                  onClick={onRemove}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t("remove")}
                </button>
                <button type="button" className={ghostBtn} onClick={() => setConfirmRemove(false)}>
                  {t("cancel")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-danger transition-colors hover:bg-danger/5"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t("removeQuestion")}
              </button>
            )}
          </div>
        </div>
      ) : null}
    </li>
  );
}
