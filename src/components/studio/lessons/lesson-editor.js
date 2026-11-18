"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  BookOpenText,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Eye,
  Lightbulb,
  ListChecks,
  Loader2,
  NotebookPen,
  PencilLine,
  Plus,
  RotateCcw,
  Save,
  Target,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import {
  generateLessonContentAction,
  saveLessonContentAction,
} from "@/app/dashboard/studio/[projectId]/lessons/actions";
import { contentToDraft, draftToContent, sameDraft } from "@/lib/studio/lessons/draft";
import { displayStatus, errorReason } from "@/lib/studio/lessons/status";
import { StudioMarkdown } from "@/components/studio/lessons/markdown";
import {
  btnGhost,
  btnInk,
  btnSmall,
  field,
  Notice,
  panel,
  StatusChip,
  useNow,
  useReasonText,
} from "@/components/studio/lessons/ui";

const POLL_MS = 8000;
const PRESETS = ["simpler", "practical", "example", "shorter", "deeper"];

async function safeCall(fn) {
  try {
    return await fn();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * One lesson of an AI Studio project: Markdown preview, structured editor, targeted rewrites.
 *
 * @param {{
 *   projectId: string, language: "ar" | "en", aiConfigured: boolean,
 *   lesson: { id: string, title: string, contentStatus: string, content: object | null,
 *     contentValid: boolean, error: string | null, updatedAt: string, number: number },
 *   entry: { moduleTitle: string, kind: string, durationMinutes: number, objectives: string[], summary: string } | null,
 *   previous: { id: string, title: string } | null,
 *   next: { id: string, title: string } | null,
 * }} props
 */
export function LessonEditor({ projectId, language, aiConfigured, lesson: initial, entry, previous, next }) {
  const t = useTranslations("Studio.lessons");
  const locale = useLocale();
  const router = useRouter();
  const reasonText = useReasonText();
  const base = `/dashboard/studio/${projectId}`;
  const contentDir = language === "ar" ? "rtl" : "ltr";

  const [lesson, setLesson] = useState(initial);
  const [baseline, setBaseline] = useState(() => contentToDraft(initial.content));
  const [draft, setDraft] = useState(baseline);
  const [mode, setMode] = useState(initial.content && !initial.contentValid ? "edit" : "preview");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { tone: "success" | "danger" | "warning", text }
  const [invalidFields, setInvalidFields] = useState([]);
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const instructionRef = useRef(null);

  const dirty = !sameDraft(draft, baseline);
  const hasContent = Boolean(lesson.content?.markdown);
  const now = useNow();
  const status = generating ? "generating" : displayStatus(lesson, now);
  const remoteGenerating = !generating && status === "generating";
  const nf = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en");

  // Unsaved edits: ask before leaving the page.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Written elsewhere (bulk run in another tab, the pipeline): refresh until it lands. The page
  // keys this component on updatedAt, so fresh data remounts it.
  useEffect(() => {
    if (!remoteGenerating || dirty) return undefined;
    const id = window.setInterval(() => router.refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [remoteGenerating, dirty, router]);

  function applySaved(saved) {
    const fresh = contentToDraft(saved.content);
    setLesson((l) => ({
      ...l,
      content: saved.content,
      contentValid: true,
      contentStatus: saved.contentStatus,
      error: saved.error,
      updatedAt: saved.updatedAt,
    }));
    setBaseline(fresh);
    setDraft(fresh);
    setInvalidFields([]);
  }

  async function generate(withInstruction) {
    if (generating || saving) return;
    if (dirty && !window.confirm(t("editor.confirmReplace"))) return;
    setGenerating(true);
    setMessage(null);
    const result = await safeCall(() => generateLessonContentAction(lesson.id, withInstruction.trim()));
    setGenerating(false);
    if (result.ok) {
      applySaved(result.lesson);
      setMode("preview");
      setRewriteOpen(false);
      setInstruction("");
      setMessage({ tone: "success", text: t(withInstruction.trim() ? "editor.rewritten" : "editor.generated") });
    } else {
      setLesson((l) => ({
        ...l,
        contentStatus: hasContent ? "ready" : result.reason === "not_configured" ? l.contentStatus : "failed",
      }));
      setMessage({ tone: "danger", text: reasonText(result.reason) });
    }
  }

  async function save() {
    if (saving || generating) return;
    const checked = draftToContent(draft, language);
    if (!checked.ok) {
      setInvalidFields(checked.fields);
      setMessage({ tone: "danger", text: t("editor.invalid") });
      return;
    }
    setSaving(true);
    setMessage(null);
    const result = await safeCall(() => saveLessonContentAction(lesson.id, checked.content));
    setSaving(false);
    if (result.ok) {
      applySaved(result.lesson);
      setMessage({ tone: "success", text: t("editor.saved") });
    } else {
      if (result.issues?.length) {
        setInvalidFields([...new Set(result.issues.map((i) => i.path.split(".")[0]))]);
      }
      setMessage({ tone: "danger", text: reasonText(result.reason) });
    }
  }

  function discard() {
    if (!window.confirm(t("editor.confirmDiscard"))) return;
    setDraft(baseline);
    setInvalidFields([]);
    setMessage(null);
  }

  function pickPreset(preset) {
    setInstruction(t(`rewrite.presetText.${preset}`));
    requestAnimationFrame(() => {
      const el = instructionRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }

  const canGenerate = aiConfigured && Boolean(entry) && !generating && !saving && !remoteGenerating;
  // Preview shows the draft, so edits can be checked before saving.
  const previewContent = mode === "preview" && dirty ? draft : contentToDraft(lesson.content);

  return (
    <div className="space-y-6">
      <Link
        href={`${base}/lessons`}
        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
      >
        <ChevronLeft className="h-3 w-3 ltr:rotate-180" aria-hidden="true" />
        {t("editor.back")}
      </Link>

      {/* Header */}
      <section className={cx(panel, "space-y-5")}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-xs font-semibold tracking-[0.12em] text-ink-muted uppercase">
              {entry ? `${entry.moduleTitle} · ` : ""}
              {t("lessonNumber", { number: nf.format(lesson.number) })}
            </p>
            <h2
              className="font-display text-3xl leading-tight tracking-tight break-words text-ink"
              lang={language}
              dir="auto"
            >
              {lesson.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
              <StatusChip status={status} />
              {entry ? <span>{t(`kind.${entry.kind}`)}</span> : null}
              {entry ? (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t("minutes", { count: entry.durationMinutes })}
                </span>
              ) : null}
              {lesson.content?.readingMinutes ? (
                <span className="inline-flex items-center gap-1">
                  <BookOpenText className="h-3 w-3" aria-hidden="true" />
                  {t("readingMinutes", { count: lesson.content.readingMinutes })}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label={t("editor.modeLabel")} className="inline-flex rounded-full border border-border bg-paper p-1">
              {[
                { key: "preview", icon: Eye },
                { key: "edit", icon: PencilLine },
              ].map(({ key, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  onClick={() => setMode(key)}
                  disabled={generating}
                  className={cx(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors disabled:opacity-40",
                    mode === key ? "bg-ink text-paper" : "text-ink-soft hover:text-ink",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(`editor.mode.${key}`)}
                </button>
              ))}
            </div>
            {hasContent ? (
              <button
                type="button"
                className={btnGhost}
                onClick={() => setRewriteOpen((o) => !o)}
                disabled={!canGenerate}
                aria-expanded={rewriteOpen}
              >
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                {t("rewrite.open")}
              </button>
            ) : (
              <button type="button" className={btnInk} onClick={() => generate("")} disabled={!canGenerate}>
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                )}
                {t("actions.writeWithAi")}
              </button>
            )}
          </div>
        </div>

        {!aiConfigured ? <Notice tone="warning" title={t("notConfigured.title")}>{t("notConfigured.body")}</Notice> : null}
        {!entry ? (
          <Notice
            tone="warning"
            title={t("editor.notInSyllabus.title")}
            action={
              <Link href={`${base}/syllabus`} className={btnSmall}>
                {t("noSyllabus.cta")}
              </Link>
            }
          >
            {t("editor.notInSyllabus.body")}
          </Notice>
        ) : null}
        {initial.content && !initial.contentValid ? (
          <Notice tone="warning">{t("editor.invalidStored")}</Notice>
        ) : null}
        {remoteGenerating ? (
          <Notice tone="info" title={t("editor.remoteGenerating.title")}>{t("editor.remoteGenerating.body")}</Notice>
        ) : null}
        {status === "failed" && !generating && !message ? (
          <Notice tone="danger" title={t("editor.lastFailed")}>{reasonText(errorReason(lesson.error))}</Notice>
        ) : null}
        {message ? (
          <div
            role={message.tone === "danger" ? "alert" : "status"}
            className={cx(
              "flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm",
              message.tone === "success"
                ? "border-success/30 bg-success/10 text-success"
                : "border-danger/30 bg-danger/10 text-danger",
            )}
          >
            {message.tone === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
            <span className="flex-1">{message.text}</span>
            <button type="button" onClick={() => setMessage(null)} className="rounded-full p-1 hover:bg-paper/50" aria-label={t("editor.dismiss")}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {rewriteOpen && hasContent ? (
          <RewritePanel
            instruction={instruction}
            setInstruction={setInstruction}
            instructionRef={instructionRef}
            onPreset={pickPreset}
            onRewrite={() => generate(instruction)}
            onRegenerate={() => generate("")}
            onClose={() => setRewriteOpen(false)}
            disabled={!canGenerate}
            generating={generating}
          />
        ) : null}
      </section>

      {generating ? <GeneratingCard rewrite={hasContent} /> : null}

      {!generating && mode === "preview" ? (
        hasContent || dirty ? (
          <Preview
            content={previewContent}
            entry={entry}
            language={language}
            dir={contentDir}
            draftNotice={dirty ? t("editor.draftPreview") : null}
          />
        ) : (
          <EmptyLesson
            canGenerate={canGenerate}
            onGenerate={() => generate("")}
            onWrite={() => setMode("edit")}
            remoteGenerating={remoteGenerating}
          />
        )
      ) : null}

      {!generating && mode === "edit" ? (
        <Editor
          draft={draft}
          setDraft={setDraft}
          invalidFields={invalidFields}
          dir={contentDir}
          language={language}
          dirty={dirty}
          saving={saving}
          onSave={save}
          onDiscard={discard}
          disabled={remoteGenerating}
        />
      ) : null}

      {previous || next ? (
        <nav aria-label={t("editor.navLabel")} className="grid gap-3 sm:grid-cols-2">
          {previous ? (
            <Link href={`${base}/lessons/${previous.id}`} className={cx(panel, "group block p-4 sm:p-5 hover:bg-paper-sunken")}>
              <span className="text-xs font-semibold text-ink-muted">{t("editor.previous")}</span>
              <span className="mt-1 block truncate font-medium text-ink group-hover:underline" dir="auto">
                {previous.title}
              </span>
            </Link>
          ) : (
            <span className="hidden sm:block" />
          )}
          {next ? (
            <Link href={`${base}/lessons/${next.id}`} className={cx(panel, "group block p-4 text-end sm:p-5 hover:bg-paper-sunken")}>
              <span className="text-xs font-semibold text-ink-muted">{t("editor.next")}</span>
              <span className="mt-1 block truncate font-medium text-ink group-hover:underline" dir="auto">
                {next.title}
              </span>
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function RewritePanel({ instruction, setInstruction, instructionRef, onPreset, onRewrite, onRegenerate, onClose, disabled, generating }) {
  const t = useTranslations("Studio.lessons");
  const id = useId();
  return (
    <div className="space-y-3 rounded-[1.5rem] border border-warm-200 bg-warm-50/60 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-ink">{t("rewrite.title")}</p>
          <p className="text-sm text-ink-soft">{t("rewrite.hint")}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-1.5 text-ink-muted hover:bg-paper hover:text-ink" aria-label={t("editor.dismiss")}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button key={p} type="button" className={btnSmall} onClick={() => onPreset(p)} disabled={disabled}>
            {t(`rewrite.presets.${p}`)}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="sr-only">
        {t("rewrite.label")}
      </label>
      <textarea
        id={id}
        ref={instructionRef}
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        maxLength={1000}
        rows={3}
        dir="auto"
        placeholder={t("rewrite.placeholder")}
        className={field}
        disabled={disabled}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={btnSmall} onClick={onRegenerate} disabled={disabled}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {t("rewrite.fromScratch")}
        </button>
        <button type="button" className={btnInk} onClick={onRewrite} disabled={disabled || !instruction.trim()}>
          {generating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
          {t("rewrite.submit")}
        </button>
      </div>
    </div>
  );
}

function GeneratingCard({ rewrite }) {
  const t = useTranslations("Studio.lessons");
  return (
    <section role="status" aria-live="polite" className={cx(panel, "flex flex-col items-center gap-4 px-6 py-16 text-center")}>
      <span className="relative inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-warm-50 text-warm-800">
        <Wand2 className="h-6 w-6" aria-hidden="true" />
        <Loader2 className="absolute -end-2 -top-2 h-5 w-5 animate-spin text-warm-600" aria-hidden="true" />
      </span>
      <div className="max-w-md space-y-1.5">
        <p className="font-display text-2xl tracking-tight text-ink">
          {t(rewrite ? "editor.generating.rewriteTitle" : "editor.generating.title")}
        </p>
        <p className="text-sm leading-relaxed text-ink-soft">{t("editor.generating.body")}</p>
      </div>
      <div className="w-full max-w-sm space-y-2" aria-hidden="true">
        {[100, 85, 92, 60].map((w, i) => (
          <div key={i} className="h-2.5 animate-pulse rounded-full bg-paper-sunken" style={{ width: `${w}%` }} />
        ))}
      </div>
    </section>
  );
}

function EmptyLesson({ canGenerate, onGenerate, onWrite, remoteGenerating }) {
  const t = useTranslations("Studio.lessons");
  return (
    <section className={cx(panel, "flex flex-col items-center gap-4 px-6 py-14 text-center")}>
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-sunken text-ink-soft">
        <NotebookPen className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="max-w-md space-y-1.5">
        <h3 className="font-display text-2xl tracking-tight text-ink">{t("editor.empty.title")}</h3>
        <p className="text-sm leading-relaxed text-ink-soft">{t("editor.empty.body")}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={btnInk} onClick={onGenerate} disabled={!canGenerate}>
          <Wand2 className="h-4 w-4" aria-hidden="true" />
          {t("actions.writeWithAi")}
        </button>
        <button type="button" className={btnGhost} onClick={onWrite} disabled={remoteGenerating}>
          <PencilLine className="h-4 w-4" aria-hidden="true" />
          {t("editor.empty.manual")}
        </button>
      </div>
    </section>
  );
}

function SideCard({ icon: Icon, title, children }) {
  return (
    <section className="rounded-[1.5rem] border border-border bg-paper-raised p-5 shadow-soft">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Read-only view of a lesson (or of the unsaved draft). */
function Preview({ content, entry, language, dir, draftNotice }) {
  const t = useTranslations("Studio.lessons");
  const keyPoints = content.keyPoints.filter((p) => p.trim());
  const glossary = content.glossary.filter((g) => g.term.trim() || g.definition.trim());
  const examples = content.examples.filter((e) => e.title.trim() || e.body.trim());
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">
        {draftNotice ? <Notice tone="info">{draftNotice}</Notice> : null}
        <article className={cx(panel, "sm:p-10")} lang={language}>
          <StudioMarkdown source={content.markdown} dir={dir} headingOffset={1} />
        </article>

        {examples.length ? (
          <section className="space-y-3" lang={language}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Lightbulb className="h-4 w-4 text-warm-700" aria-hidden="true" />
              {t("sections.examples")}
            </h3>
            <div className="grid gap-3">
              {examples.map((ex, i) => (
                <article key={i} className="rounded-[1.5rem] border border-border bg-paper-raised p-5 shadow-soft" dir={dir}>
                  <h4 className="mb-2 font-semibold text-ink">{ex.title}</h4>
                  <StudioMarkdown source={ex.body} dir={dir} compact headingOffset={3} />
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {content.activity.trim() ? (
          <section className="rounded-[1.5rem] border border-warm-200 bg-warm-50 p-5 sm:p-6" lang={language}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-warm-900">
              <NotebookPen className="h-4 w-4" aria-hidden="true" />
              {t("sections.activity")}
            </h3>
            <StudioMarkdown source={content.activity} dir={dir} compact headingOffset={3} />
          </section>
        ) : null}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6" lang={language}>
        {content.summary.trim() ? (
          <SideCard icon={BookOpenText} title={t("sections.summary")}>
            <p className="text-sm leading-relaxed text-ink-soft" dir={dir}>
              {content.summary}
            </p>
          </SideCard>
        ) : null}
        {keyPoints.length ? (
          <SideCard icon={ListChecks} title={t("sections.keyPoints")}>
            <ul className="space-y-2" dir={dir}>
              {keyPoints.map((p, i) => (
                <li key={i} className="flex gap-2 text-sm leading-relaxed text-ink-soft">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </SideCard>
        ) : null}
        {entry?.objectives?.length ? (
          <SideCard icon={Target} title={t("sections.objectives")}>
            <ul className="list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-ink-soft marker:text-ink-muted" dir={dir}>
              {entry.objectives.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </SideCard>
        ) : null}
        {glossary.length ? (
          <SideCard icon={BookOpenText} title={t("sections.glossary")}>
            <dl className="space-y-3" dir={dir}>
              {glossary.map((g, i) => (
                <div key={i}>
                  <dt className="text-sm font-semibold text-ink">{g.term}</dt>
                  <dd className="text-sm leading-relaxed text-ink-soft">{g.definition}</dd>
                </div>
              ))}
            </dl>
          </SideCard>
        ) : null}
      </aside>
    </div>
  );
}

function FieldBlock({ label, hint, htmlFor, invalid, children, action }) {
  const t = useTranslations("Studio.lessons");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">
            {label}
          </label>
          {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
      {invalid ? <p className="text-xs font-medium text-danger">{t(`editor.fieldErrors.${invalid}`)}</p> : null}
    </div>
  );
}

/** Structured editor for every field of LessonContentSchema. */
function Editor({ draft, setDraft, invalidFields, dir, language, dirty, saving, onSave, onDiscard, disabled }) {
  const t = useTranslations("Studio.lessons");
  const uid = useId();
  const bad = (key) => (invalidFields.includes(key) ? key : null);
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const setRow = (key, index, patch) =>
    setDraft((d) => ({
      ...d,
      [key]: d[key].map((row, i) => (i === index ? (typeof row === "string" ? patch : { ...row, ...patch }) : row)),
    }));
  const addRow = (key, row) => setDraft((d) => ({ ...d, [key]: [...d[key], row] }));
  const removeRow = (key, index) => setDraft((d) => ({ ...d, [key]: d[key].filter((_, i) => i !== index) }));

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <fieldset disabled={disabled || saving} className="space-y-6">
        <section className={cx(panel, "space-y-6")}>
          <FieldBlock
            label={t("editor.fields.markdown")}
            hint={t("editor.hints.markdown")}
            htmlFor={`${uid}-md`}
            invalid={bad("markdown")}
            action={
              <span className="text-xs text-ink-muted tabular-nums" dir="ltr">
                {draft.markdown.length} / 60000
              </span>
            }
          >
            <textarea
              id={`${uid}-md`}
              value={draft.markdown}
              onChange={(e) => set("markdown", e.target.value)}
              rows={22}
              maxLength={60000}
              dir={dir}
              lang={language}
              spellCheck
              aria-invalid={Boolean(bad("markdown"))}
              className={cx(field, "min-h-[24rem] resize-y font-mono text-[13px] leading-6")}
            />
          </FieldBlock>

          <FieldBlock label={t("editor.fields.summary")} hint={t("editor.hints.summary")} htmlFor={`${uid}-summary`} invalid={bad("summary")}>
            <textarea
              id={`${uid}-summary`}
              value={draft.summary}
              onChange={(e) => set("summary", e.target.value)}
              rows={3}
              maxLength={2000}
              dir={dir}
              lang={language}
              aria-invalid={Boolean(bad("summary"))}
              className={field}
            />
          </FieldBlock>
        </section>

        <section className={cx(panel, "space-y-4")}>
          <FieldBlock
            label={t("editor.fields.keyPoints")}
            hint={t("editor.hints.keyPoints")}
            invalid={bad("keyPoints")}
            action={
              <button type="button" className={btnSmall} onClick={() => addRow("keyPoints", "")} disabled={draft.keyPoints.length >= 12}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("editor.add")}
              </button>
            }
          >
            <ol className="space-y-2">
              {draft.keyPoints.map((point, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-center text-xs font-semibold text-ink-muted tabular-nums">{i + 1}</span>
                  <input
                    value={point}
                    onChange={(e) => setRow("keyPoints", i, e.target.value)}
                    maxLength={400}
                    dir={dir}
                    lang={language}
                    aria-label={t("editor.fields.keyPointN", { number: i + 1 })}
                    aria-invalid={Boolean(bad("keyPoints"))}
                    className={cx(field, "h-10 py-0")}
                  />
                  <RemoveButton onClick={() => removeRow("keyPoints", i)} label={t("editor.remove")} />
                </li>
              ))}
            </ol>
          </FieldBlock>
        </section>

        <section className={cx(panel, "space-y-4")}>
          <FieldBlock
            label={t("editor.fields.examples")}
            hint={t("editor.hints.examples")}
            invalid={bad("examples")}
            action={
              <button type="button" className={btnSmall} onClick={() => addRow("examples", { title: "", body: "" })} disabled={draft.examples.length >= 10}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("editor.add")}
              </button>
            }
          >
            {draft.examples.length === 0 ? <p className="text-sm text-ink-muted">{t("editor.none")}</p> : null}
            <div className="space-y-3">
              {draft.examples.map((ex, i) => (
                <div key={i} className="space-y-2 rounded-2xl border border-border bg-paper p-3">
                  <div className="flex items-center gap-2">
                    <input
                      value={ex.title}
                      onChange={(e) => setRow("examples", i, { title: e.target.value })}
                      maxLength={200}
                      dir={dir}
                      lang={language}
                      placeholder={t("editor.fields.exampleTitle")}
                      aria-label={t("editor.fields.exampleTitle")}
                      aria-invalid={Boolean(bad("examples"))}
                      className={cx(field, "h-10 py-0 font-semibold")}
                    />
                    <RemoveButton onClick={() => removeRow("examples", i)} label={t("editor.remove")} />
                  </div>
                  <textarea
                    value={ex.body}
                    onChange={(e) => setRow("examples", i, { body: e.target.value })}
                    maxLength={4000}
                    rows={4}
                    dir={dir}
                    lang={language}
                    placeholder={t("editor.fields.exampleBody")}
                    aria-label={t("editor.fields.exampleBody")}
                    aria-invalid={Boolean(bad("examples"))}
                    className={cx(field, "font-mono text-[13px]")}
                  />
                </div>
              ))}
            </div>
          </FieldBlock>
        </section>

        <section className={cx(panel, "space-y-4")}>
          <FieldBlock
            label={t("editor.fields.glossary")}
            hint={t("editor.hints.glossary")}
            invalid={bad("glossary")}
            action={
              <button type="button" className={btnSmall} onClick={() => addRow("glossary", { term: "", definition: "" })} disabled={draft.glossary.length >= 30}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("editor.add")}
              </button>
            }
          >
            {draft.glossary.length === 0 ? <p className="text-sm text-ink-muted">{t("editor.none")}</p> : null}
            <div className="space-y-2">
              {draft.glossary.map((g, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-start">
                  <input
                    value={g.term}
                    onChange={(e) => setRow("glossary", i, { term: e.target.value })}
                    maxLength={120}
                    dir={dir}
                    lang={language}
                    placeholder={t("editor.fields.term")}
                    aria-label={t("editor.fields.term")}
                    aria-invalid={Boolean(bad("glossary"))}
                    className={cx(field, "h-10 py-0 font-semibold")}
                  />
                  <textarea
                    value={g.definition}
                    onChange={(e) => setRow("glossary", i, { definition: e.target.value })}
                    maxLength={600}
                    rows={2}
                    dir={dir}
                    lang={language}
                    placeholder={t("editor.fields.definition")}
                    aria-label={t("editor.fields.definition")}
                    aria-invalid={Boolean(bad("glossary"))}
                    className={field}
                  />
                  <RemoveButton onClick={() => removeRow("glossary", i)} label={t("editor.remove")} />
                </div>
              ))}
            </div>
          </FieldBlock>
        </section>

        <section className={cx(panel, "space-y-6")}>
          <FieldBlock label={t("editor.fields.activity")} hint={t("editor.hints.activity")} htmlFor={`${uid}-activity`} invalid={bad("activity")}>
            <textarea
              id={`${uid}-activity`}
              value={draft.activity}
              onChange={(e) => set("activity", e.target.value)}
              rows={5}
              maxLength={3000}
              dir={dir}
              lang={language}
              aria-invalid={Boolean(bad("activity"))}
              className={field}
            />
          </FieldBlock>
          <FieldBlock label={t("editor.fields.readingMinutes")} hint={t("editor.hints.readingMinutes")} htmlFor={`${uid}-minutes`} invalid={bad("readingMinutes")}>
            <input
              id={`${uid}-minutes`}
              type="number"
              inputMode="numeric"
              min={1}
              max={240}
              step={1}
              value={draft.readingMinutes}
              onChange={(e) => set("readingMinutes", e.target.value)}
              placeholder={t("editor.auto")}
              aria-invalid={Boolean(bad("readingMinutes"))}
              className={cx(field, "h-10 w-32 py-0")}
            />
          </FieldBlock>
        </section>
      </fieldset>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-full border border-border bg-paper-raised/95 px-4 py-2.5 shadow-soft backdrop-blur">
        <span className={cx("text-sm", dirty ? "font-semibold text-warm-800" : "text-ink-muted")} role="status">
          {dirty ? t("editor.unsaved") : t("editor.upToDate")}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" className={btnSmall} onClick={onDiscard} disabled={!dirty || saving}>
            {t("editor.discard")}
          </button>
          <button type="submit" className={cx(btnInk, "h-9")} disabled={!dirty || saving || disabled}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            {saving ? t("editor.saving") : t("editor.save")}
          </button>
        </div>
      </div>
    </form>
  );
}

function RemoveButton({ onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-danger/10 hover:text-danger"
    >
      <Trash2 className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
