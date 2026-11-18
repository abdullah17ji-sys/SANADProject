"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ChevronLeft,
  Clapperboard,
  Clock,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  Wand2,
} from "lucide-react";
import { SCENE_TYPES } from "@/lib/studio/schemas";
import {
  MAX_SCENES,
  MIN_SCENES,
  blankScene,
  duplicateSceneAt,
  insertBlankScene,
  isGenerating,
  issueCode,
  issueScene,
  moveScene,
  nextSceneId,
  totalSeconds,
  validateStoryboard,
} from "@/lib/studio/storyboard/model";
import {
  generateStoryboardAction,
  saveStoryboardAction,
} from "@/app/dashboard/studio/[projectId]/storyboard/actions";
import { btnPrimary, btnSecondary, cx, input, label } from "@/components/courses/ui";
import { SceneCard } from "@/components/studio/storyboard/scene-card";
import {
  Notice,
  StoryboardStatusPill,
  failureKey,
  useDurationFormat,
} from "@/components/studio/storyboard/storyboard-ui";

const primary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = cx(btnSecondary, "rounded-full");

function starterStoryboard(title) {
  return {
    title: title || "",
    scenes: [blankScene("title", "s1"), blankScene("concept", "s2"), blankScene("outro", "s3")],
  };
}

/**
 * Storyboard editor of one lesson. Edits are local until "Save", which validates with the same
 * rules as the server (StoryboardSchema + per-type checks) and then saves through the action.
 */
export function StoryboardEditor({ projectId, language, brand, aiConfigured, lesson }) {
  const t = useTranslations("Studio.storyboard");
  const tShell = useTranslations("Studio.shell");
  const formatDuration = useDurationFormat();
  const contentDir = { dir: language === "ar" ? "rtl" : "ltr", lang: language };

  const [board, setBoard] = useState(lesson.storyboard);
  const [savedBoard, setSavedBoard] = useState(lesson.storyboard);
  const [status, setStatus] = useState(() => {
    if (lesson.storyboardStatus !== "generating") return lesson.storyboardStatus;
    // A "generating" row left behind by an interrupted request is shown as failed.
    if (isGenerating(lesson)) return "generating";
    return lesson.storyboard ? "ready" : "failed";
  });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null); // "save" | "generate" | null
  const [error, setError] = useState(lesson.failed && !lesson.storyboard ? "errors.generation_failed" : null);
  const [issues, setIssues] = useState([]);
  const [notice, setNotice] = useState(null);
  const [lastDeleted, setLastDeleted] = useState(null);
  const [direction, setDirection] = useState("");
  const [showDirection, setShowDirection] = useState(false);
  const [newType, setNewType] = useState("concept");

  const scenes = useMemo(() => board?.scenes ?? [], [board]);
  const total = totalSeconds(scenes);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return undefined;
    const onLeave = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  const problemsByScene = useMemo(() => {
    const map = new Map();
    for (const issue of issues) {
      const i = issueScene(issue);
      if (i == null) continue;
      map.set(i, [...(map.get(i) ?? []), { code: issueCode(issue) }]);
    }
    return map;
  }, [issues]);
  const boardIssues = issues.filter((i) => issueScene(i) == null);

  const edit = (nextScenes) => {
    setBoard((b) => ({ ...b, scenes: nextScenes }));
    setDirty(true);
    setNotice(null);
  };

  async function generate() {
    if (board && !window.confirm(t(dirty ? "confirmRegenerateDirty" : "confirmRegenerate"))) return;
    setBusy("generate");
    setStatus("generating");
    setError(null);
    setIssues([]);
    setNotice(null);
    try {
      const result = await generateStoryboardAction(lesson.id, { instruction: direction });
      if (result.ok) {
        setBoard(result.lesson.storyboard);
        setSavedBoard(result.lesson.storyboard);
        setStatus("ready");
        setDirty(false);
        setLastDeleted(null);
        setNotice(result.polished ? "generated" : "generatedDraft");
      } else {
        setStatus(board ? "ready" : "failed");
        setError(failureKey(result));
      }
    } catch {
      setStatus(board ? "ready" : "failed");
      setError("errors.unknown");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    const local = validateStoryboard(board, { language });
    if (!local.ok) {
      setIssues(local.issues);
      setError("errors.fix_issues");
      return;
    }
    setBusy("save");
    setError(null);
    setIssues([]);
    try {
      const result = await saveStoryboardAction(lesson.id, local.storyboard);
      if (result.ok) {
        setBoard(result.lesson.storyboard);
        setSavedBoard(result.lesson.storyboard);
        setStatus("ready");
        setDirty(false);
        setLastDeleted(null);
        setNotice("saved");
      } else {
        if (result.issues) setIssues(result.issues);
        setError(result.issues ? "errors.fix_issues" : failureKey(result));
      }
    } catch {
      setError("errors.unknown");
    } finally {
      setBusy(null);
    }
  }

  const disabled = busy != null || status === "generating";
  const backHref = `/dashboard/studio/${projectId}/storyboard`;

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <Link href={backHref} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink">
            <ChevronLeft className="h-3 w-3 ltr:rotate-180" aria-hidden="true" />
            {t("editor.back")}
          </Link>
          <h2 className="font-display text-2xl leading-tight tracking-tight break-words text-ink" {...contentDir}>
            {lesson.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <StoryboardStatusPill status={status} />
            {scenes.length ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full bg-paper-sunken px-2.5 py-0.5 font-semibold text-ink-soft">
                  <Clapperboard className="h-3 w-3" aria-hidden="true" />
                  {t("sceneCount", { count: scenes.length })}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-paper-sunken px-2.5 py-0.5 font-semibold text-ink-soft">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t("totalDuration", { duration: formatDuration(total) })}
                </span>
              </>
            ) : null}
          </div>
        </div>
        {board ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={secondary} disabled={disabled || !aiConfigured || !lesson.hasContent} onClick={() => setShowDirection((v) => !v)} aria-expanded={showDirection}>
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              {t("actions.regenerate")}
            </button>
            <button type="button" className={primary} disabled={disabled || !dirty} onClick={save}>
              {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              {t("actions.save")}
            </button>
          </div>
        ) : null}
      </div>

      {!aiConfigured ? <Notice tone="notice">{tShell("notConfigured")}</Notice> : null}
      {error ? <Notice>{t(error)}</Notice> : null}
      {boardIssues.length ? (
        <Notice>
          <ul className="space-y-0.5">
            {[...new Set(boardIssues.map(issueCode))].map((code) => (
              <li key={code}>{t(`issues.${code}`, { min: MIN_SCENES, max: MAX_SCENES })}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-2xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
          {t(`notices.${notice}`)}
        </p>
      ) : null}

      {(showDirection || !board) && lesson.hasContent ? (
        <section className="shadow-soft space-y-4 rounded-[2rem] border border-border bg-paper-raised p-6">
          {!board ? (
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-display text-xl text-ink">{t("editor.emptyTitle")}</p>
                <p className="mt-1 text-sm text-ink-muted">{t("editor.emptyBody")}</p>
              </div>
            </div>
          ) : null}
          <div>
            <label htmlFor="storyboard-direction" className={label}>
              {t("editor.direction")}
            </label>
            <textarea
              id="storyboard-direction"
              value={direction}
              maxLength={2000}
              rows={2}
              onChange={(e) => setDirection(e.target.value)}
              placeholder={t("editor.directionPlaceholder")}
              className={cx(input, "py-2 text-sm")}
              disabled={disabled}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primary} disabled={disabled || !aiConfigured} onClick={generate}>
              {busy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
              {busy === "generate" ? t("actions.generating") : board ? t("actions.regenerate") : t("actions.generate")}
            </button>
            {!board ? (
              <button
                type="button"
                className={secondary}
                disabled={disabled}
                onClick={() => {
                  setBoard(starterStoryboard(lesson.title));
                  setDirty(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("actions.startBlank")}
              </button>
            ) : null}
          </div>
          {busy === "generate" ? <p className="text-xs text-ink-muted">{t("generatingHint")}</p> : null}
        </section>
      ) : null}

      {!board && !lesson.hasContent ? (
        <div className="flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
            <Clapperboard className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-base font-semibold text-ink">{t("needsContentTitle")}</p>
          <p className="mt-1 max-w-sm text-sm text-ink-muted">{t("needsContentBody")}</p>
          <Link href={`/dashboard/studio/${projectId}/lessons`} className={cx(secondary, "mt-5")}>
            {t("actions.goToLessons")}
          </Link>
        </div>
      ) : null}

      {board ? (
        <>
          <div className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6">
            <label htmlFor="storyboard-title" className={label}>
              {t("fields.videoTitle")}
            </label>
            <input
              id="storyboard-title"
              value={board.title}
              maxLength={200}
              disabled={disabled}
              onChange={(e) => {
                const title = e.target.value;
                setBoard((b) => ({ ...b, title }));
                setDirty(true);
              }}
              className={cx(input, "h-11")}
              {...contentDir}
            />
          </div>

          <ol className="space-y-4">
            {scenes.map((scene, i) => (
              <li key={scene.id} className="space-y-4">
                <SceneCard
                  scene={scene}
                  index={i}
                  total={scenes.length}
                  language={language}
                  brand={brand}
                  disabled={disabled}
                  problems={problemsByScene.get(i)}
                  canDelete={scenes.length > MIN_SCENES}
                  onChange={(next) => edit(scenes.map((s, j) => (j === i ? next : s)))}
                  onMove={(delta) => {
                    edit(moveScene(scenes, i, i + delta));
                    setIssues([]);
                  }}
                  onDuplicate={() => {
                    if (scenes.length < MAX_SCENES) edit(duplicateSceneAt(scenes, i));
                  }}
                  onDelete={() => {
                    setLastDeleted({ scene, index: i });
                    edit(scenes.filter((_, j) => j !== i));
                    setIssues([]);
                  }}
                />
                {i < scenes.length - 1 && scenes.length < MAX_SCENES ? (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => edit(insertBlankScene(scenes, i, "concept"))}
                      className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1 text-xs font-semibold text-ink-muted transition-colors hover:border-ink-faint hover:text-ink disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      {t("actions.insertHere")}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>

          {scenes.length < MAX_SCENES ? (
            <div className="flex flex-wrap items-end gap-3 rounded-[2rem] border border-dashed border-border bg-paper-raised p-5">
              <div className="min-w-48">
                <label htmlFor="new-scene-type" className={label}>
                  {t("fields.newSceneType")}
                </label>
                <select id="new-scene-type" value={newType} onChange={(e) => setNewType(e.target.value)} className={cx(input, "h-10 text-sm")} disabled={disabled}>
                  {SCENE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`types.${type}`)}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className={secondary} disabled={disabled} onClick={() => edit(insertBlankScene(scenes, scenes.length - 1, newType))}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("actions.addScene")}
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-ink-muted">{t("maxScenes", { max: MAX_SCENES })}</p>
          )}
        </>
      ) : null}

      {dirty || lastDeleted ? (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="shadow-lifted flex flex-wrap items-center gap-3 rounded-full border border-border bg-paper-raised px-4 py-2">
            {lastDeleted ? (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink"
                onClick={() => {
                  const { scene, index } = lastDeleted;
                  const taken = new Set(scenes.map((s) => s.id));
                  const restored = taken.has(scene.id) ? { ...scene, id: nextSceneId(taken) } : scene;
                  edit([...scenes.slice(0, index), restored, ...scenes.slice(index)]);
                  setLastDeleted(null);
                }}
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                {t("actions.undoDelete")}
              </button>
            ) : null}
            {dirty ? (
              <>
                <span className="text-sm text-ink-muted">{t("unsaved")}</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink disabled:opacity-50"
                  disabled={disabled}
                  onClick={() => {
                    if (!window.confirm(t("confirmDiscard"))) return;
                    setBoard(savedBoard);
                    setDirty(false);
                    setIssues([]);
                    setError(null);
                    setLastDeleted(null);
                  }}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t("actions.discard")}
                </button>
                <button type="button" className={cx(btnPrimary, "h-9 rounded-full")} disabled={disabled} onClick={save}>
                  {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  {t("actions.save")}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
