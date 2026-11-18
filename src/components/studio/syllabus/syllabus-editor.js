"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Layers,
  ListOrdered,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
} from "lucide-react";
import { cx, input } from "@/components/courses/ui";
import {
  LIMITS,
  canMoveLesson,
  cleanDraft,
  flattenLessons,
  moveItem,
  moveLesson,
  newLesson,
  newModule,
  removedLessonIds,
  syllabusTotals,
  validateDraft,
} from "@/lib/studio/syllabus/outline";
import { regenerateModuleAction, saveSyllabusAction } from "@/app/dashboard/studio/[projectId]/syllabus/actions";
import { GeneratePanel, GenerationReport } from "@/components/studio/syllabus/generate-panel";
import { ModuleCard, RemovalWarning } from "@/components/studio/syllabus/outline-items";
import { Alert, useFormatMinutes, useReasonMessage } from "@/components/studio/syllabus/shared";

/**
 * Outline editor. Keeps a local draft; nothing is stored until "Save", which validates with
 * SyllabusSchema (client and server) and syncs studio_lessons. Removing lessons that already
 * have generated content asks for confirmation first.
 */
export function SyllabusEditor({
  projectId,
  brief,
  initialSyllabus,
  initialDraft,
  initialReport = null,
  contentLessonIds,
  aiConfigured,
  onReplaced,
}) {
  const t = useTranslations("Studio.syllabus");
  const router = useRouter();
  const reasonMessage = useReasonMessage();
  const [saved, setSaved] = useState(initialSyllabus);
  const [draft, setDraft] = useState(initialDraft);
  const [freshId, setFreshId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const [report, setReport] = useState(initialReport);
  const [notice, setNotice] = useState(null); // { tone, text }
  const [announcement, setAnnouncement] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState(null); // { syllabus, titles }
  const [regeneratingId, setRegeneratingId] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [saving, startSaving] = useTransition();
  const focusAfter = useRef(null);

  const contentIds = useMemo(() => new Set(contentLessonIds), [contentLessonIds]);
  const validation = useMemo(() => validateDraft(draft), [draft]);
  const dirty = useMemo(
    () => !saved || JSON.stringify(cleanDraft(draft)) !== JSON.stringify(cleanDraft(saved)),
    [draft, saved],
  );
  const busy = saving || generating || Boolean(regeneratingId);
  const lessonCountWithContent = useMemo(
    () => flattenLessons(saved).filter((l) => contentIds.has(l.id)).length,
    [saved, contentIds],
  );

  // Unsaved edits: ask before leaving the page.
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Keep keyboard focus on the moved item's button (or its sibling at an edge).
  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    const el = document.querySelector(`[data-move="${target.id}-${target.dir}"]`);
    const other = document.querySelector(`[data-move="${target.id}-${target.dir === "up" ? "down" : "up"}"]`);
    if (el && !el.disabled) el.focus();
    else if (other && !other.disabled) other.focus();
  }, [draft]);

  const update = useCallback((fn) => {
    setNotice(null);
    setPendingRemoval(null);
    setDraft((d) => fn(d));
  }, []);

  // --- Module operations ----------------------------------------------------------------------

  const changeModule = (mi, patch) =>
    update((d) => ({ ...d, modules: d.modules.map((m, i) => (i === mi ? { ...m, ...patch } : m)) }));

  const moveModule = (mi, delta) => {
    const mod = draft.modules[mi];
    focusAfter.current = { id: mod.id, dir: delta < 0 ? "up" : "down" };
    update((d) => ({ ...d, modules: moveItem(d.modules, mi, delta) }));
    setAnnouncement(t("announce.moduleMoved", { title: mod.title || t("untitledModule"), position: mi + delta + 1 }));
  };

  const removeModule = (mi) => {
    const mod = draft.modules[mi];
    update((d) => ({ ...d, modules: d.modules.filter((_, i) => i !== mi) }));
    setAnnouncement(t("announce.moduleRemoved", { title: mod.title || t("untitledModule") }));
  };

  const addModule = () => {
    const reserved = flattenLessons(saved).map((l) => l.id);
    const mod = newModule(draft, {
      title: t("newModuleTitle", { n: draft.modules.length + 1 }),
      lessonTitle: t("newLessonTitle"),
      reserved,
    });
    setFreshId(mod.id);
    update((d) => ({ ...d, modules: [...d.modules, mod] }));
  };

  // --- Lesson operations ----------------------------------------------------------------------

  const changeLesson = (mi, li, patch) =>
    update((d) => ({
      ...d,
      modules: d.modules.map((m, i) =>
        i === mi ? { ...m, lessons: m.lessons.map((l, j) => (j === li ? { ...l, ...patch } : l)) } : m,
      ),
    }));

  const moveLessonAt = (mi, li, delta) => {
    const lesson = draft.modules[mi].lessons[li];
    focusAfter.current = { id: lesson.id, dir: delta < 0 ? "up" : "down" };
    update((d) => moveLesson(d, mi, li, delta));
    setAnnouncement(t("announce.lessonMoved", { title: lesson.title || t("untitledLesson") }));
  };

  const removeLesson = (mi, li) => {
    const lesson = draft.modules[mi].lessons[li];
    update((d) => ({
      ...d,
      modules: d.modules.map((m, i) => (i === mi ? { ...m, lessons: m.lessons.filter((_, j) => j !== li) } : m)),
    }));
    setAnnouncement(t("announce.lessonRemoved", { title: lesson.title || t("untitledLesson") }));
  };

  const addLesson = (mi) => {
    // Never reuse the id of a saved lesson that was removed in this draft: its row (and
    // content) would come back under the new lesson.
    const reserved = flattenLessons(saved).map((l) => l.id);
    const lesson = newLesson(draft, mi, { title: "", reserved });
    setFreshId(lesson.id);
    update((d) => ({
      ...d,
      modules: d.modules.map((m, i) => (i === mi ? { ...m, lessons: [...m.lessons, lesson] } : m)),
    }));
  };

  // --- AI -------------------------------------------------------------------------------------

  const regenerateModule = async (mi, instruction) => {
    if (!validation.ok) {
      setNotice({ tone: "danger", text: t("validation.fixFirst") });
      return false;
    }
    const mod = draft.modules[mi];
    setRegeneratingId(mod.id);
    setNotice(null);
    let result;
    try {
      result = await regenerateModuleAction(projectId, validation.syllabus, mod.id, instruction);
    } catch {
      result = { ok: false, reason: "unavailable" };
    }
    setRegeneratingId(null);
    if (!result?.ok) {
      setNotice({ tone: "danger", text: reasonMessage(result) });
      return false;
    }
    update((d) => ({ ...d, modules: d.modules.map((m) => (m.id === mod.id ? result.module : m)) }));
    setHighlightId(mod.id);
    setNotice({ tone: "info", text: t("regenerateModule.done", { title: result.module.title }) });
    return true;
  };

  const onGenerated = (result) => {
    setSaved(result.syllabus);
    setDraft(result.syllabus);
    setReport({ phases: result.phases, critique: result.critique });
    setHighlightId(null);
    setPendingRemoval(null);
    setNotice(null);
    onReplaced?.(result.syllabus);
    router.refresh();
  };

  // --- Save -----------------------------------------------------------------------------------

  const doSave = (syllabus) => {
    setPendingRemoval(null);
    startSaving(async () => {
      let result;
      try {
        result = await saveSyllabusAction(projectId, syllabus);
      } catch {
        result = { ok: false, reason: "unavailable" };
      }
      if (!result?.ok) {
        setNotice({ tone: "danger", text: reasonMessage(result) });
        return;
      }
      setSaved(result.syllabus);
      setDraft(result.syllabus);
      setHighlightId(null);
      setFreshId(null);
      setNotice({ tone: "success", text: t("saved", { count: result.lessonCount }) });
      onReplaced?.(result.syllabus);
      router.refresh();
    });
  };

  const save = () => {
    if (!validation.ok) {
      setNotice({ tone: "danger", text: t("validation.summary", { count: validation.paths.size }) });
      return;
    }
    const removed = saved ? removedLessonIds(saved, validation.syllabus).filter((id) => contentIds.has(id)) : [];
    if (removed.length) {
      const titles = flattenLessons(saved)
        .filter((l) => removed.includes(l.id))
        .map((l) => l.title);
      setPendingRemoval({ syllabus: validation.syllabus, titles });
      return;
    }
    doSave(validation.syllabus);
  };

  const discard = () => {
    if (!saved) return;
    setDraft(saved);
    setPendingRemoval(null);
    setHighlightId(null);
    setNotice(null);
  };

  const regenerateWarnings = [
    dirty && saved ? t("generate.warnUnsaved") : null,
    lessonCountWithContent ? t("generate.warnContent", { count: lessonCountWithContent }) : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>

      <TotalsCard draft={draft} brief={brief} />

      <GenerationReport result={report} onDismiss={() => setReport(null)} />

      {/* Sticky action bar */}
      <div className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-full border border-border bg-paper-raised/95 px-4 py-2 shadow-soft backdrop-blur">
        <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink-soft">
          {!validation.ok ? (
            <>
              <AlertTriangle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              {t("validation.summary", { count: validation.paths.size })}
            </>
          ) : dirty ? (
            <>
              <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
              {t("unsaved")}
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              {t("allSaved")}
            </>
          )}
        </p>
        {dirty && saved ? (
          <button
            type="button"
            onClick={discard}
            disabled={busy}
            className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-semibold text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t("discard")}
          </button>
        ) : null}
        {!dirty && saved ? (
          <Link
            href={`/dashboard/studio/${projectId}/lessons`}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90"
          >
            {t("next")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            {saving ? t("saving") : t("save")}
          </button>
        )}
      </div>

      {pendingRemoval ? (
        <RemovalWarning
          titles={pendingRemoval.titles}
          pending={saving}
          onConfirm={() => doSave(pendingRemoval.syllabus)}
          onCancel={() => setPendingRemoval(null)}
        />
      ) : null}

      {notice ? (
        <Alert tone={notice.tone} icon={notice.tone === "danger" ? AlertTriangle : CheckCircle2}>
          <p>{notice.text}</p>
        </Alert>
      ) : null}

      <div className="space-y-5">
        {draft.modules.map((mod, mi) => (
          <ModuleCard
            key={mod.id}
            module={mod}
            index={mi}
            count={draft.modules.length}
            invalidPaths={validation.paths}
            contentIds={contentIds}
            freshId={freshId}
            disabled={busy}
            aiConfigured={aiConfigured}
            regenerating={regeneratingId === mod.id}
            highlighted={highlightId === mod.id}
            onChange={changeModule}
            onMove={moveModule}
            onRemove={removeModule}
            onAddLesson={addLesson}
            onLessonChange={changeLesson}
            onLessonMove={moveLessonAt}
            onLessonRemove={removeLesson}
            canMoveLesson={(m, l, delta) => canMoveLesson(draft, m, l, delta)}
            onRegenerate={regenerateModule}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={addModule}
        disabled={busy || draft.modules.length >= LIMITS.modules}
        className="flex w-full items-center justify-center gap-2 rounded-[2rem] border border-dashed border-border bg-paper-raised/50 px-6 py-5 text-sm font-semibold text-ink-soft transition-colors hover:border-border-strong hover:text-ink disabled:opacity-40"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("addModule")}
      </button>

      <FinalProjectCard
        value={draft.finalProject ?? ""}
        disabled={busy}
        invalid={validation.paths.has("finalProject")}
        onChange={(finalProject) => update((d) => ({ ...d, finalProject }))}
      />

      <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-6">
        <div className="mb-4 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-warm-50 text-warm-800">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-lg text-ink">{t("regenerateAll.title")}</h2>
            <p className="text-sm text-ink-muted">{t("regenerateAll.body")}</p>
          </div>
        </div>
        <GeneratePanel
          projectId={projectId}
          aiConfigured={aiConfigured}
          mode="regenerate"
          warnings={regenerateWarnings}
          onGenerated={onGenerated}
          onPendingChange={setGenerating}
        />
      </section>
    </div>
  );
}

function TotalsCard({ draft, brief }) {
  const t = useTranslations("Studio.syllabus");
  const formatMinutes = useFormatMinutes();
  const totals = syllabusTotals(cleanDraft(draft), brief?.estimatedHours);
  const pct = totals.targetMinutes ? Math.min(100, Math.round((totals.minutes / totals.targetMinutes) * 100)) : 0;
  const statusTone = {
    on: "text-success",
    under: "text-warning",
    over: "text-warning",
    unknown: "text-ink-muted",
  }[totals.status];
  const barTone = { on: "bg-success", under: "bg-warning", over: "bg-warning", unknown: "bg-ink-faint" }[totals.status];

  return (
    <section
      aria-label={t("totals.label")}
      className="grid gap-4 rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.6fr)] sm:p-6"
    >
      <Stat icon={Layers} label={t("totals.modules")} value={totals.modules} />
      <Stat icon={ListOrdered} label={t("totals.lessons")} value={totals.lessons} />
      <Stat icon={Clock} label={t("totals.duration")} value={formatMinutes(totals.minutes)} />
      <div className="space-y-2 sm:border-s sm:border-border sm:ps-5">
        <p className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink-muted">
          <span>{t("totals.target", { target: totals.targetMinutes ? formatMinutes(totals.targetMinutes) : "—" })}</span>
          <span className={cx("font-semibold", statusTone)}>{t(`totals.status.${totals.status}`)}</span>
        </p>
        <div
          className="h-2 overflow-hidden rounded-full bg-paper-sunken"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={t("totals.progress")}
        >
          <div className={cx("h-full rounded-full transition-all", barTone)} style={{ width: `${pct}%` }} />
        </div>
        <p className="text-xs text-ink-muted">
          {t("totals.kinds", {
            lecture: totals.kinds.lecture,
            demo: totals.kinds.demo,
            practice: totals.kinds.practice,
            case: totals.kinds.case,
          })}
        </p>
      </div>
    </section>
  );
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-paper-sunken text-ink-soft">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{label}</p>
        <p className="font-display text-xl text-ink tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function FinalProjectCard({ value, disabled, invalid, onChange }) {
  const t = useTranslations("Studio.syllabus");
  return (
    <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-6">
      <label htmlFor="syllabus-final-project" className="mb-3 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-paper-sunken text-ink-soft">
          <Flag className="h-4 w-4" aria-hidden="true" />
        </span>
        <span>
          <span className="block font-display text-lg text-ink">{t("finalProject.title")}</span>
          <span className="block text-sm text-ink-muted">{t("finalProject.body")}</span>
        </span>
      </label>
      <textarea
        id="syllabus-final-project"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={LIMITS.finalProject}
        rows={3}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        placeholder={t("finalProject.placeholder")}
        className={cx(input, "resize-y py-2.5 leading-relaxed")}
      />
    </section>
  );
}
