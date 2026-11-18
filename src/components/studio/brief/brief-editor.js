"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Check, Plus, X } from "lucide-react";
import { btnIcon, cx, input, label } from "@/components/courses/ui";
import { LEVELS } from "@/lib/studio/schemas";
import { moveItem } from "@/lib/studio/brief/logic";

/**
 * Editable form of every BriefSchema field. Fully controlled: `brief` is the draft and
 * `onChange(patch)` merges a partial update. `errors` maps zod paths ("outcomes.2") to
 * fieldErrors.* keys.
 */
export function BriefEditor({ brief, onChange, errors = {}, disabled = false }) {
  const t = useTranslations("Studio.brief");
  const id = useId();
  const err = (key) => (errors[key] ? <FieldError code={errors[key]} /> : null);
  const listErrors = (key) =>
    Object.fromEntries(
      Object.entries(errors)
        .filter(([k]) => k.startsWith(`${key}.`))
        .map(([k, v]) => [Number(k.slice(key.length + 1)), v]),
    );

  return (
    <div className="space-y-6">
      <EditorSection title={t("editor.identity")} hint={t("editor.identityHint")}>
        <div>
          <label htmlFor={`${id}-title`} className={label}>
            {t("editor.title")}
          </label>
          <input
            id={`${id}-title`}
            dir="auto"
            maxLength={200}
            value={brief.title}
            onChange={(e) => onChange({ title: e.target.value })}
            disabled={disabled}
            aria-invalid={errors.title ? true : undefined}
            className={cx(input, "h-12 font-display text-lg")}
          />
          {err("title")}
        </div>
        <TitleOptions brief={brief} onChange={onChange} disabled={disabled} />
        <div>
          <label htmlFor={`${id}-subtitle`} className={label}>
            {t("editor.subtitle")}
          </label>
          <input
            id={`${id}-subtitle`}
            dir="auto"
            maxLength={300}
            value={brief.subtitle}
            onChange={(e) => onChange({ subtitle: e.target.value })}
            disabled={disabled}
            aria-invalid={errors.subtitle ? true : undefined}
            className={cx(input, "h-10")}
          />
          {err("subtitle")}
        </div>
        <div>
          <label htmlFor={`${id}-description`} className={label}>
            {t("editor.description")}
          </label>
          <textarea
            id={`${id}-description`}
            dir="auto"
            rows={7}
            maxLength={3000}
            value={brief.description}
            onChange={(e) => onChange({ description: e.target.value })}
            disabled={disabled}
            aria-invalid={errors.description ? true : undefined}
            className={cx(input, "resize-y py-3 leading-relaxed")}
          />
          {err("description")}
        </div>
      </EditorSection>

      <EditorSection title={t("editor.learner")} hint={t("editor.learnerHint")}>
        <div>
          <label htmlFor={`${id}-audience`} className={label}>
            {t("editor.audience")}
          </label>
          <textarea
            id={`${id}-audience`}
            dir="auto"
            rows={3}
            maxLength={500}
            value={brief.audience}
            onChange={(e) => onChange({ audience: e.target.value })}
            disabled={disabled}
            aria-invalid={errors.audience ? true : undefined}
            className={cx(input, "resize-y py-3 leading-relaxed")}
          />
          {err("audience")}
        </div>
        <ListEditor
          legend={t("editor.prerequisites")}
          hint={t("editor.prerequisitesHint")}
          items={brief.prerequisites}
          onChange={(prerequisites) => onChange({ prerequisites })}
          max={10}
          maxLength={300}
          addLabel={t("editor.addPrerequisite")}
          itemLabel={(n) => t("editor.prerequisiteN", { n })}
          errors={listErrors("prerequisites")}
          disabled={disabled}
        />
      </EditorSection>

      <EditorSection title={t("editor.outcomes")} hint={t("editor.outcomesHint")}>
        <ListEditor
          items={brief.outcomes}
          onChange={(outcomes) => onChange({ outcomes })}
          min={2}
          max={12}
          maxLength={300}
          numbered
          reorder
          multiline
          addLabel={t("editor.addOutcome")}
          itemLabel={(n) => t("editor.outcomeN", { n })}
          errors={listErrors("outcomes")}
          listError={errors.outcomes}
          disabled={disabled}
        />
      </EditorSection>

      <EditorSection title={t("editor.details")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-level`} className={label}>
              {t("intake.level")}
            </label>
            <select
              id={`${id}-level`}
              value={brief.level}
              onChange={(e) => onChange({ level: e.target.value })}
              disabled={disabled}
              className={cx(input, "h-10")}
            >
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {t(`levels.${level}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-hours`} className={label}>
              {t("editor.estimatedHours")}
            </label>
            <div className="relative">
              <input
                id={`${id}-hours`}
                type="number"
                inputMode="decimal"
                min={0.5}
                max={100}
                step={0.5}
                value={Number.isFinite(brief.estimatedHours) ? brief.estimatedHours : ""}
                onChange={(e) =>
                  onChange({ estimatedHours: e.target.value === "" ? Number.NaN : Number(e.target.value) })
                }
                disabled={disabled}
                aria-invalid={errors.estimatedHours ? true : undefined}
                className={cx(input, "h-10 pe-14")}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-ink-muted">
                {t("intake.hoursUnit")}
              </span>
            </div>
            {err("estimatedHours")}
          </div>
          <div>
            <label htmlFor={`${id}-category`} className={label}>
              {t("editor.category")}
            </label>
            <input
              id={`${id}-category`}
              dir="auto"
              maxLength={100}
              value={brief.category}
              onChange={(e) => onChange({ category: e.target.value })}
              disabled={disabled}
              className={cx(input, "h-10")}
            />
            {err("category")}
          </div>
          <div>
            <label htmlFor={`${id}-tone`} className={label}>
              {t("editor.tone")}
            </label>
            <input
              id={`${id}-tone`}
              dir="auto"
              maxLength={200}
              value={brief.tone}
              onChange={(e) => onChange({ tone: e.target.value })}
              disabled={disabled}
              placeholder={t("editor.tonePlaceholder")}
              className={cx(input, "h-10")}
            />
            {err("tone")}
          </div>
        </div>
        <TagInput
          tags={brief.tags}
          onChange={(tags) => onChange({ tags })}
          disabled={disabled}
          error={errors.tags ?? Object.values(listErrors("tags"))[0]}
        />
      </EditorSection>
    </div>
  );
}

function EditorSection({ title, hint, children }) {
  return (
    <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7">
      <header className="mb-5">
        <h3 className="font-display text-xl tracking-tight text-ink">{title}</h3>
        {hint ? <p className="mt-1 text-sm leading-relaxed text-ink-soft">{hint}</p> : null}
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function FieldError({ code }) {
  const t = useTranslations("Studio.brief");
  return <p className="mt-1.5 text-xs font-medium text-danger">{t(`fieldErrors.${code}`)}</p>;
}

/** Alternative titles as chips: pick one to make it the title (the old title becomes an option). */
function TitleOptions({ brief, onChange, disabled }) {
  const t = useTranslations("Studio.brief");
  const options = brief.titleOptions ?? [];
  if (!options.length) return null;

  const pick = (i) => {
    const chosen = options[i];
    const rest = options.filter((_, j) => j !== i);
    const previous = brief.title.trim();
    onChange({
      title: chosen,
      titleOptions: previous ? [previous, ...rest].slice(0, 6) : rest,
    });
  };

  return (
    <div>
      <p className="mb-2 text-[13px] font-medium text-ink">{t("editor.titleOptions")}</p>
      <ul className="flex flex-wrap gap-2">
        {options.map((option, i) => (
          <li
            key={`${option}-${i}`}
            className="inline-flex max-w-full items-center rounded-full border border-border bg-paper text-sm text-ink-soft transition-colors hover:border-primary/40"
          >
            <button
              type="button"
              onClick={() => pick(i)}
              disabled={disabled}
              dir="auto"
              title={t("editor.useTitle")}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-s-full py-1.5 ps-3 pe-2 text-start hover:text-ink disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 break-words">{option}</span>
            </button>
            <button
              type="button"
              onClick={() => onChange({ titleOptions: options.filter((_, j) => j !== i) })}
              disabled={disabled}
              aria-label={t("editor.removeOption", { option })}
              className="me-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-paper-sunken hover:text-danger disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-muted">{t("editor.titleOptionsHint")}</p>
    </div>
  );
}

/** A list of short texts with add / remove and (optionally) reorder. */
function ListEditor({
  legend,
  hint,
  items,
  onChange,
  min = 0,
  max,
  maxLength,
  numbered = false,
  reorder = false,
  multiline = false,
  addLabel,
  itemLabel,
  errors = {},
  listError,
  disabled,
}) {
  const t = useTranslations("Studio.brief");
  const set = (i, value) => onChange(items.map((it, j) => (j === i ? value : it)));
  const Field = multiline ? "textarea" : "input";

  return (
    <fieldset>
      {legend ? <legend className={label}>{legend}</legend> : null}
      {hint ? <p className="-mt-1 mb-2 text-xs text-ink-muted">{hint}</p> : null}
      {items.length === 0 ? <p className="mb-2 text-sm text-ink-muted italic">{t("editor.noneYet")}</p> : null}
      <ol className="space-y-2">
        {items.map((item, i) => (
          <li key={i}>
            <div className="flex items-start gap-2">
              {numbered ? (
                <span className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary tabular-nums">
                  {i + 1}
                </span>
              ) : null}
              <Field
                dir="auto"
                value={item}
                maxLength={maxLength}
                rows={multiline ? 2 : undefined}
                onChange={(e) => set(i, e.target.value)}
                disabled={disabled}
                aria-label={itemLabel(i + 1)}
                aria-invalid={errors[i] ? true : undefined}
                className={cx(input, multiline ? "min-h-10 resize-y py-2 leading-relaxed" : "h-10")}
              />
              <div className="flex shrink-0 items-center">
                {reorder ? (
                  <>
                    <button
                      type="button"
                      className={btnIcon}
                      onClick={() => onChange(moveItem(items, i, i - 1))}
                      disabled={disabled || i === 0}
                      aria-label={t("editor.moveUp", { item: itemLabel(i + 1) })}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={btnIcon}
                      onClick={() => onChange(moveItem(items, i, i + 1))}
                      disabled={disabled || i === items.length - 1}
                      aria-label={t("editor.moveDown", { item: itemLabel(i + 1) })}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className={cx(btnIcon, "hover:text-danger")}
                  onClick={() => onChange(items.filter((_, j) => j !== i))}
                  disabled={disabled || items.length <= min}
                  aria-label={t("editor.remove", { item: itemLabel(i + 1) })}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {errors[i] ? (
              <div className={numbered ? "ps-8" : undefined}>
                <FieldError code={errors[i]} />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      {listError ? <FieldError code={listError} /> : null}
      {!max || items.length < max ? (
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          disabled={disabled}
          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-4 text-sm font-medium text-ink-soft transition-colors hover:border-primary/50 hover:text-ink disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {addLabel}
        </button>
      ) : null}
    </fieldset>
  );
}

/** Tags as removable chips; Enter or comma adds the typed tag. */
function TagInput({ tags, onChange, disabled, error }) {
  const t = useTranslations("Studio.brief");
  const id = useId();
  const [draft, setDraft] = useState("");
  const full = tags.length >= 12;

  const commit = (text = draft) => {
    const value = text.replace(/^#+/, "").replace(/[,،]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
    if (value && !full && !tags.some((tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      onChange([...tags, value]);
    }
    setDraft("");
  };

  return (
    <div>
      <label htmlFor={`${id}-tag`} className={label}>
        {t("editor.tags")}
      </label>
      <div
        className={cx(
          "flex flex-wrap items-center gap-1.5 rounded-xl border bg-paper p-1.5 transition-colors focus-within:border-primary/60",
          error ? "border-danger" : "border-border",
        )}
      >
        {tags.map((tag, i) => (
          <span
            key={`${tag}-${i}`}
            dir="auto"
            className="inline-flex items-center gap-1 rounded-full bg-paper-sunken py-1 ps-3 pe-1 text-xs font-medium text-ink"
          >
            {tag}
            <button
              type="button"
              onClick={() => onChange(tags.filter((_, j) => j !== i))}
              disabled={disabled}
              aria-label={t("editor.removeTag", { tag })}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-ink-muted hover:bg-paper hover:text-danger"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={`${id}-tag`}
          dir="auto"
          value={draft}
          maxLength={60}
          onChange={(e) => {
            const value = e.target.value;
            // A typed comma (Latin or Arabic) ends the tag.
            if (/[,،]$/.test(value)) commit(value.slice(0, -1));
            else setDraft(value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Backspace" && !draft && tags.length) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => commit()}
          disabled={disabled || full}
          placeholder={full ? t("editor.tagsFull") : t("editor.tagsPlaceholder")}
          className="h-8 min-w-[8rem] flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-faint"
        />
      </div>
      {error ? <FieldError code={error} /> : null}
    </div>
  );
}
