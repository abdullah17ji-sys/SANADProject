"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { cx, input } from "@/components/courses/ui";
import { LESSON_KINDS, LIMITS, moduleMinutes } from "@/lib/studio/syllabus/outline";
import { Alert, KindBadge, useFormatMinutes } from "@/components/studio/syllabus/shared";

const iconBtn =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";
const fieldLabel = "mb-1 block text-[12px] font-semibold text-ink-soft";

/**
 * One module of the outline: header (title, summary, minutes), its lessons, and the
 * "regenerate this module" panel.
 */
export function ModuleCard({
  module: mod,
  index,
  count,
  invalidPaths,
  contentIds,
  freshId,
  disabled,
  aiConfigured,
  regenerating,
  highlighted,
  onChange,
  onMove,
  onRemove,
  onAddLesson,
  onLessonChange,
  onLessonMove,
  onLessonRemove,
  canMoveLesson,
  onRegenerate,
}) {
  const t = useTranslations("Studio.syllabus");
  const formatMinutes = useFormatMinutes();
  const titleId = useId();
  const summaryId = useId();
  const instructionId = useId();
  const path = `modules.${index}`;
  const titleInvalid = invalidPaths.has(`${path}.title`) || invalidPaths.has(`${path}.id`);
  const summaryInvalid = invalidPaths.has(`${path}.summary`);
  const [editing, setEditing] = useState(mod.id === freshId);
  const [regenOpen, setRegenOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const showForm = editing || titleInvalid || summaryInvalid;
  const headingId = `${mod.id}-heading`;

  return (
    <section
      aria-labelledby={headingId}
      className={cx(
        "rounded-[2rem] border bg-paper-raised shadow-soft transition-colors",
        highlighted ? "border-warm-300 ring-2 ring-warm-200" : "border-border",
      )}
    >
      <header className="flex flex-wrap items-start gap-3 border-b border-border p-5 sm:p-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-ink font-display text-base text-paper">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
            {t("moduleLabel", { n: index + 1 })}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {t("lessonCount", { count: mod.lessons.length })}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {formatMinutes(moduleMinutes(mod))}
          </p>
          <h3 id={headingId} className="font-display text-xl leading-snug break-words text-ink">
            {mod.title || <span className="text-ink-faint">{t("untitledModule")}</span>}
          </h3>
          {!showForm && mod.summary ? (
            <p className="max-w-prose text-sm leading-relaxed text-ink-soft">{mod.summary}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-0.5" role="group" aria-label={t("moduleActions", { title: mod.title || t("untitledModule") })}>
          <button
            type="button"
            className={iconBtn}
            data-move={`${mod.id}-up`}
            onClick={() => onMove(index, -1)}
            disabled={disabled || index === 0}
            aria-label={t("a11y.moduleUp", { title: mod.title || t("untitledModule") })}
            title={t("moveUp")}
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={iconBtn}
            data-move={`${mod.id}-down`}
            onClick={() => onMove(index, 1)}
            disabled={disabled || index === count - 1}
            aria-label={t("a11y.moduleDown", { title: mod.title || t("untitledModule") })}
            title={t("moveDown")}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cx(iconBtn, editing && "bg-paper-sunken text-ink")}
            onClick={() => setEditing((v) => !v)}
            disabled={disabled}
            aria-expanded={showForm}
            aria-label={t("a11y.editModule", { title: mod.title || t("untitledModule") })}
            title={t("edit")}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          {aiConfigured ? (
            <button
              type="button"
              className={cx(iconBtn, regenOpen && "bg-paper-sunken text-ink")}
              onClick={() => setRegenOpen((v) => !v)}
              disabled={disabled}
              aria-expanded={regenOpen}
              aria-label={t("a11y.regenerateModule", { title: mod.title || t("untitledModule") })}
              title={t("regenerateModule.button")}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className={cx(iconBtn, "hover:text-danger")}
            onClick={() => onRemove(index)}
            disabled={disabled || count <= 1}
            aria-label={t("a11y.removeModule", { title: mod.title || t("untitledModule") })}
            title={t("remove")}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {showForm ? (
          <div className="grid w-full gap-3 pt-2">
            <div>
              <label htmlFor={titleId} className={fieldLabel}>{t("fields.moduleTitle")}</label>
              <input
                id={titleId}
                value={mod.title}
                maxLength={LIMITS.title}
                autoFocus={mod.id === freshId}
                disabled={disabled}
                aria-invalid={titleInvalid || undefined}
                onChange={(e) => onChange(index, { title: e.target.value })}
                className={cx(input, "h-10")}
              />
              {titleInvalid ? <FieldError>{t("validation.title")}</FieldError> : null}
            </div>
            <div>
              <label htmlFor={summaryId} className={fieldLabel}>{t("fields.moduleSummary")}</label>
              <textarea
                id={summaryId}
                value={mod.summary}
                maxLength={LIMITS.summary}
                rows={2}
                disabled={disabled}
                aria-invalid={summaryInvalid || undefined}
                onChange={(e) => onChange(index, { summary: e.target.value })}
                className={cx(input, "resize-y py-2 leading-relaxed")}
              />
            </div>
          </div>
        ) : null}

        {regenOpen && aiConfigured ? (
          <div className="w-full space-y-2 rounded-2xl bg-paper-sunken p-4">
            <label htmlFor={instructionId} className="block text-[13px] font-semibold text-ink">
              {t("regenerateModule.label")}
            </label>
            <textarea
              id={instructionId}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              maxLength={1000}
              rows={2}
              disabled={regenerating || disabled}
              placeholder={t("regenerateModule.placeholder")}
              className={cx(input, "resize-y py-2 leading-relaxed")}
            />
            <p className="text-xs text-ink-muted">{t("regenerateModule.hint")}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await onRegenerate(index, instruction.trim());
                  if (ok) {
                    setInstruction("");
                    setRegenOpen(false);
                  }
                }}
                disabled={regenerating || disabled}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90 disabled:opacity-50"
              >
                {regenerating ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {regenerating ? t("regenerateModule.working") : t("regenerateModule.run")}
              </button>
              <button
                type="button"
                onClick={() => setRegenOpen(false)}
                disabled={regenerating}
                className="inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-raised disabled:opacity-50"
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        ) : null}
      </header>

      <ol className="divide-y divide-border">
        {mod.lessons.map((lesson, li) => (
          <LessonRow
            key={lesson.id}
            lesson={lesson}
            moduleIndex={index}
            index={li}
            number={`${index + 1}.${li + 1}`}
            invalidPaths={invalidPaths}
            hasContent={contentIds.has(lesson.id)}
            fresh={lesson.id === freshId}
            disabled={disabled}
            canRemove={mod.lessons.length > 1}
            canMoveUp={canMoveLesson(index, li, -1)}
            canMoveDown={canMoveLesson(index, li, 1)}
            onChange={(patch) => onLessonChange(index, li, patch)}
            onMove={(delta) => onLessonMove(index, li, delta)}
            onRemove={() => onLessonRemove(index, li)}
          />
        ))}
      </ol>
      <div className="p-3 sm:px-5">
        <button
          type="button"
          onClick={() => onAddLesson(index)}
          disabled={disabled || mod.lessons.length >= LIMITS.lessonsPerModule}
          className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-semibold text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink disabled:opacity-40"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addLesson")}
        </button>
      </div>
    </section>
  );
}

function LessonRow({
  lesson,
  moduleIndex,
  index,
  number,
  invalidPaths,
  hasContent,
  fresh,
  disabled,
  canRemove,
  canMoveUp,
  canMoveDown,
  onChange,
  onMove,
  onRemove,
}) {
  const t = useTranslations("Studio.syllabus");
  const formatMinutes = useFormatMinutes();
  const ids = { title: useId(), kind: useId(), duration: useId(), summary: useId(), objectives: useId() };
  const path = `modules.${moduleIndex}.lessons.${index}`;
  const bad = (field) => invalidPaths.has(`${path}.${field}`) || [...invalidPaths].some((p) => p.startsWith(`${path}.${field}.`));
  const anyInvalid = [...invalidPaths].some((p) => p === path || p.startsWith(`${path}.`));
  const [editing, setEditing] = useState(fresh);
  const showForm = editing || anyInvalid;
  const name = lesson.title || t("untitledLesson");
  const duration = Number(lesson.durationMinutes);

  return (
    <li className={cx("px-5 py-4 sm:px-6", anyInvalid && "bg-danger/5")}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-0.5 w-9 shrink-0 text-sm font-semibold text-ink-muted tabular-nums">{number}</span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-semibold break-words text-ink">
            {lesson.title || <span className="font-normal text-ink-faint">{t("untitledLesson")}</span>}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <KindBadge kind={lesson.kind} />
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {Number.isFinite(duration) && duration > 0 ? formatMinutes(duration) : "—"}
            </span>
            {hasContent ? (
              <span className="inline-flex items-center gap-1 text-success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t("hasContent")}
              </span>
            ) : null}
            {anyInvalid ? (
              <span className="inline-flex items-center gap-1 text-danger">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {t("validation.needsAttention")}
              </span>
            ) : null}
          </div>
          {!showForm && lesson.summary ? (
            <p className="text-sm leading-relaxed text-ink-soft">{lesson.summary}</p>
          ) : null}
          {!showForm && lesson.objectives?.filter((o) => o.trim()).length ? (
            <ul className="space-y-1 pt-1 text-sm text-ink-soft">
              {lesson.objectives
                .filter((o) => o.trim())
                .map((o, i) => (
                  <li key={i} className="flex gap-2">
                    <Target className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
                    <span className="min-w-0 break-words">{o}</span>
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
        <div className="flex items-center gap-0.5" role="group" aria-label={t("lessonActions", { title: name })}>
          <button
            type="button"
            className={iconBtn}
            data-move={`${lesson.id}-up`}
            onClick={() => onMove(-1)}
            disabled={disabled || !canMoveUp}
            aria-label={t("a11y.lessonUp", { title: name })}
            title={t("moveUp")}
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={iconBtn}
            data-move={`${lesson.id}-down`}
            onClick={() => onMove(1)}
            disabled={disabled || !canMoveDown}
            aria-label={t("a11y.lessonDown", { title: name })}
            title={t("moveDown")}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cx(iconBtn, showForm && "bg-paper-sunken text-ink")}
            onClick={() => setEditing((v) => !v)}
            disabled={disabled}
            aria-expanded={showForm}
            aria-label={showForm ? t("a11y.closeLesson", { title: name }) : t("a11y.editLesson", { title: name })}
            title={showForm ? t("done") : t("edit")}
          >
            {showForm ? <X className="h-4 w-4" aria-hidden="true" /> : <Pencil className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={cx(iconBtn, "hover:text-danger")}
            onClick={onRemove}
            disabled={disabled || !canRemove}
            aria-label={t("a11y.removeLesson", { title: name })}
            title={canRemove ? t("remove") : t("lastLesson")}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {showForm ? (
        <div className="mt-4 grid gap-3 ps-0 sm:ps-12">
          <div>
            <label htmlFor={ids.title} className={fieldLabel}>{t("fields.lessonTitle")}</label>
            <input
              id={ids.title}
              value={lesson.title}
              maxLength={LIMITS.title}
              autoFocus={fresh}
              disabled={disabled}
              aria-invalid={bad("title") || bad("id") || undefined}
              onChange={(e) => onChange({ title: e.target.value })}
              className={cx(input, "h-10")}
            />
            {bad("title") || bad("id") ? <FieldError>{t("validation.title")}</FieldError> : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.kind} className={fieldLabel}>{t("fields.kind")}</label>
              <select
                id={ids.kind}
                value={lesson.kind}
                disabled={disabled}
                onChange={(e) => onChange({ kind: e.target.value })}
                className={cx(input, "h-10")}
              >
                {LESSON_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`kinds.${k}`)} — {t(`kindHints.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={ids.duration} className={fieldLabel}>{t("fields.duration")}</label>
              <input
                id={ids.duration}
                type="number"
                inputMode="numeric"
                min={LIMITS.minDuration}
                max={LIMITS.maxDuration}
                step={1}
                value={lesson.durationMinutes ?? ""}
                disabled={disabled}
                aria-invalid={bad("durationMinutes") || undefined}
                onChange={(e) => onChange({ durationMinutes: e.target.value === "" ? "" : Number(e.target.value) })}
                className={cx(input, "h-10")}
              />
              {bad("durationMinutes") ? (
                <FieldError>{t("validation.duration", { min: LIMITS.minDuration, max: LIMITS.maxDuration })}</FieldError>
              ) : null}
            </div>
          </div>
          <div>
            <label htmlFor={ids.summary} className={fieldLabel}>{t("fields.lessonSummary")}</label>
            <textarea
              id={ids.summary}
              value={lesson.summary}
              maxLength={LIMITS.summary}
              rows={2}
              disabled={disabled}
              onChange={(e) => onChange({ summary: e.target.value })}
              className={cx(input, "resize-y py-2 leading-relaxed")}
            />
          </div>
          <div>
            <label htmlFor={ids.objectives} className={fieldLabel}>{t("fields.objectives")}</label>
            <textarea
              id={ids.objectives}
              value={(lesson.objectives ?? []).join("\n")}
              rows={Math.min(8, Math.max(3, (lesson.objectives?.length ?? 0) + 1))}
              disabled={disabled}
              aria-invalid={bad("objectives") || undefined}
              aria-describedby={`${ids.objectives}-hint`}
              onChange={(e) => onChange({ objectives: e.target.value.split("\n") })}
              className={cx(input, "resize-y py-2 leading-relaxed")}
            />
            <p id={`${ids.objectives}-hint`} className="mt-1 text-xs text-ink-muted">
              {t("fields.objectivesHint", { max: LIMITS.objectives })}
            </p>
            {bad("objectives") ? <FieldError>{t("validation.objectives", { max: LIMITS.objectives })}</FieldError> : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

function FieldError({ children }) {
  return <p className="mt-1 text-[13px] text-danger">{children}</p>;
}

export function RemovalWarning({ titles, onConfirm, onCancel, pending }) {
  const t = useTranslations("Studio.syllabus");
  return (
    <Alert tone="warning" icon={AlertCircle}>
      <p className="font-semibold">{t("removal.title", { count: titles.length })}</p>
      <p className="text-ink-soft">{t("removal.body")}</p>
      <ul className="list-disc space-y-0.5 ps-5 text-ink-soft">
        {titles.map((title, i) => (
          <li key={i}>{title}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground hover:opacity-90 disabled:opacity-50"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
          {t("removal.confirm")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-raised disabled:opacity-50"
        >
          {t("cancel")}
        </button>
      </div>
    </Alert>
  );
}
