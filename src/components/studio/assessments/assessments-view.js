"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  BookOpenText,
  CircleHelp,
  Eye,
  GraduationCap,
  ListTree,
  Loader2,
  Pencil,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import { SectionCard } from "@/components/courses/section-card";
import {
  deleteFinalExamAction,
  deleteLessonQuizAction,
  generateFinalExamAction,
  generateLessonQuizAction,
  saveFinalExamAction,
  saveLessonQuizAction,
} from "@/app/dashboard/studio/[projectId]/assessments/actions";
import { groupByModule } from "@/lib/studio/assessments/view-model";
import { quizStats } from "@/lib/studio/assessments/quiz-utils";
import { QuizEditor } from "@/components/studio/assessments/quiz-editor";
import { QuizPreview } from "@/components/studio/assessments/quiz-preview";
import {
  DifficultyBadge,
  ProgressBar,
  ReasonAlert,
  StatusPill,
  ghostBtn,
  primaryBtn,
  secondaryBtn,
} from "@/components/studio/assessments/parts";

const STOP_REASONS = new Set(["not_configured", "unauthenticated", "forbidden"]);

/** A lesson's quiz still needs generating (content is ready, no quiz, nothing running). */
function isMissing(lesson) {
  return lesson.contentReady && !lesson.quiz && lesson.quizStatus !== "generating";
}

/**
 * Assessments tab: per-lesson quizzes (generate / regenerate / edit / preview, plus a sequential
 * "generate all missing" loop) and the course final exam.
 * @param {{ project: { id: string, language: "ar" | "en", hasSyllabus: boolean,
 *   syllabus: { modules: { id: string, title: string }[] } | null, finalExam: object | null },
 *   lessons: ReturnType<typeof import("@/lib/studio/assessments/view-model").toClientLesson>[],
 *   aiConfigured: boolean }} props
 */
export function AssessmentsView({ project, lessons: initialLessons, aiConfigured }) {
  const t = useTranslations("Studio.assessments");
  const [lessons, setLessons] = useState(initialLessons);
  const [busy, setBusy] = useState(() => new Set());
  const [reasons, setReasons] = useState({});
  const [panel, setPanel] = useState(null); // { id: lessonId | "exam", mode: "edit" | "preview" }
  const [dirty, setDirty] = useState(false);
  const [bulk, setBulk] = useState(null);
  const [exam, setExam] = useState(project.finalExam);
  const stopRef = useRef(false);

  const groups = useMemo(() => groupByModule(lessons, project.syllabus), [lessons, project.syllabus]);
  const missing = lessons.filter((l) => isMissing(l) && !busy.has(l.id));
  const withQuiz = lessons.filter((l) => l.quiz).length;
  const needContent = lessons.filter((l) => !l.contentReady && !l.quiz).length;
  const totalQuestions = lessons.reduce((n, l) => n + (l.quiz?.questions?.length ?? 0), 0);

  const replaceLesson = (next) => setLessons((all) => all.map((l) => (l.id === next.id ? next : l)));
  const patchLesson = (id, patch) => setLessons((all) => all.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const openPanel = useCallback(
    (next) => {
      if (dirty && !window.confirm(t("discardConfirm"))) return;
      setDirty(false);
      setPanel(next);
    },
    [dirty, t],
  );
  const closePanel = () => {
    setDirty(false);
    setPanel(null);
  };

  /** Generate one lesson's quiz; returns the action result. */
  const runLesson = async (lesson) => {
    setBusy((b) => new Set(b).add(lesson.id));
    setReasons((r) => ({ ...r, [lesson.id]: null }));
    patchLesson(lesson.id, { quizStatus: "generating" });
    let result;
    try {
      result = await generateLessonQuizAction(lesson.id);
    } catch {
      result = { ok: false, reason: "unknown" };
    }
    if (result.ok) {
      replaceLesson(result.lesson);
    } else {
      patchLesson(lesson.id, { quizStatus: lesson.quiz ? "ready" : "failed" });
      setReasons((r) => ({ ...r, [lesson.id]: result.reason }));
    }
    setBusy((b) => {
      const next = new Set(b);
      next.delete(lesson.id);
      return next;
    });
    return result;
  };

  const generateAll = async () => {
    const queue = missing;
    if (!queue.length) return;
    stopRef.current = false;
    setBulk({ running: true, done: 0, total: queue.length, ok: 0, failed: 0, current: queue[0].title, reason: null });
    let stopReason = null;
    for (const lesson of queue) {
      if (stopRef.current) break;
      setBulk((b) => ({ ...b, current: lesson.title }));
      const result = await runLesson(lesson);
      setBulk((b) => ({
        ...b,
        done: b.done + 1,
        ok: b.ok + (result.ok ? 1 : 0),
        failed: b.failed + (result.ok ? 0 : 1),
      }));
      if (!result.ok && STOP_REASONS.has(result.reason)) {
        stopReason = result.reason;
        break;
      }
    }
    setBulk((b) => ({ ...b, running: false, stopped: stopRef.current, reason: stopReason }));
  };

  if (!project.hasSyllabus || lessons.length === 0) {
    return (
      <SectionCard icon={CircleHelp} title={t("title")} subtitle={t("subtitle")}>
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-paper-sunken text-ink-muted">
            <ListTree className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="font-display text-lg text-ink">{t("noSyllabus.title")}</p>
          <p className="max-w-md text-sm text-ink-muted">{t("noSyllabus.body")}</p>
          <Link href={`/dashboard/studio/${project.id}/syllabus`} className={cx(secondaryBtn, "mt-2")}>
            {t("noSyllabus.cta")}
          </Link>
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6">
      {!aiConfigured ? (
        <div role="status" className="flex items-start gap-3 rounded-[2rem] border border-warning/40 bg-warning/10 px-5 py-4 text-sm text-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p>{t("notConfigured")}</p>
        </div>
      ) : null}

      {/* Overview + bulk generation */}
      <section className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-2xl leading-tight tracking-tight text-ink">{t("title")}</h2>
            <p className="mt-1 max-w-xl text-sm text-ink-muted">{t("subtitle")}</p>
          </div>
          {bulk?.running ? (
            <button
              type="button"
              className={secondaryBtn}
              disabled={bulk.stopping}
              onClick={() => {
                stopRef.current = true;
                setBulk((b) => ({ ...b, stopping: true }));
              }}
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              {bulk.stopping ? t("bulk.stopping") : t("bulk.stop")}
            </button>
          ) : (
            <button type="button" className={primaryBtn} disabled={!aiConfigured || missing.length === 0} onClick={generateAll}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {missing.length ? t("bulk.generate", { count: missing.length }) : t("bulk.nothing")}
            </button>
          )}
        </div>

        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
          <Stat label={t("stats.quizzes")} value={t("stats.quizzesValue", { ready: withQuiz, total: lessons.length })} />
          <Stat label={t("stats.questions")} value={totalQuestions} />
          <Stat
            label={t("stats.finalExam")}
            value={exam?.questions?.length ? t("questionsCount", { count: exam.questions.length }) : t("stats.examNone")}
          />
        </dl>

        {needContent > 0 ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
            <BookOpenText className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("bulk.needsContent", { count: needContent })}
          </p>
        ) : null}

        {bulk ? (
          <div className="mt-5 space-y-2 rounded-3xl bg-paper-sunken/60 px-5 py-4" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-ink">
                {bulk.running
                  ? t("bulk.progress", { done: bulk.done, total: bulk.total })
                  : bulk.failed
                    ? t("bulk.doneWithFailures", { ok: bulk.ok, failed: bulk.failed })
                    : t("bulk.done", { ok: bulk.ok })}
              </span>
              {bulk.running ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-muted">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  <span className="truncate">{t("bulk.current", { title: bulk.current })}</span>
                </span>
              ) : (
                <button type="button" className={ghostBtn} onClick={() => setBulk(null)} aria-label={t("close")}>
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <ProgressBar value={bulk.total ? bulk.done / bulk.total : 0} label={t("bulk.progressLabel")} />
            {!bulk.running && bulk.stopped ? <p className="text-xs text-ink-muted">{t("bulk.stopped")}</p> : null}
            {bulk.reason ? <ReasonAlert reason={bulk.reason} className="mt-2" /> : null}
          </div>
        ) : null}
      </section>

      {/* Lesson quizzes */}
      {groups.map((group, gi) => (
        <section key={group.key} className="shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised">
          <header className="flex items-center gap-3 border-b border-border/60 px-6 py-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warm-50 text-xs font-bold text-warm-800">
              {gi + 1}
            </span>
            <h3 className="min-w-0 font-display text-lg leading-tight text-ink">{group.title}</h3>
          </header>
          <ul className="divide-y divide-border/60">
            {group.lessons.map((lesson) => (
              <LessonRow
                key={lesson.id}
                lesson={lesson}
                language={project.language}
                busy={busy.has(lesson.id)}
                bulkRunning={Boolean(bulk?.running)}
                aiConfigured={aiConfigured}
                reason={reasons[lesson.id]}
                panel={panel?.id === lesson.id ? panel.mode : null}
                onPanel={(mode) => openPanel(mode ? { id: lesson.id, mode } : null)}
                onGenerate={() => runLesson(lesson)}
                onDirtyChange={setDirty}
                onSave={async (quiz) => {
                  const result = await saveLessonQuizAction(lesson.id, quiz);
                  if (result.ok) replaceLesson(result.lesson);
                  return result;
                }}
                onDelete={async () => {
                  const result = await deleteLessonQuizAction(lesson.id);
                  if (result.ok) {
                    replaceLesson(result.lesson);
                    closePanel();
                  } else {
                    setReasons((r) => ({ ...r, [lesson.id]: result.reason }));
                  }
                }}
              />
            ))}
          </ul>
        </section>
      ))}

      <FinalExamSection
        project={project}
        exam={exam}
        onExamChange={setExam}
        lessons={lessons}
        aiConfigured={aiConfigured}
        panel={panel?.id === "exam" ? panel.mode : null}
        onPanel={(mode) => openPanel(mode ? { id: "exam", mode } : null)}
        onClosePanel={closePanel}
        onDirtyChange={setDirty}
      />
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-3xl border border-border/70 bg-paper px-5 py-4">
      <dt className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{label}</dt>
      <dd className="mt-1.5 font-display text-2xl leading-tight text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/** Generate/regenerate button with a confirm step when it would replace an existing quiz. */
function GenerateButton({ hasQuiz, busy, disabled, onGenerate, labels }) {
  const [confirming, setConfirming] = useState(false);
  if (busy) {
    return (
      <span className="inline-flex h-9 items-center gap-2 rounded-full bg-warm-50 px-4 text-sm font-semibold text-warm-800">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {labels.generating}
      </span>
    );
  }
  if (confirming) {
    return (
      <span className="inline-flex items-center gap-1">
        <button
          type="button"
          autoFocus
          className={cx(primaryBtn, "h-9 px-4")}
          onClick={() => {
            setConfirming(false);
            onGenerate();
          }}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {labels.confirm}
        </button>
        <button type="button" className={ghostBtn} onClick={() => setConfirming(false)}>
          {labels.cancel}
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={hasQuiz ? ghostBtn : cx(primaryBtn, "h-9 px-4")}
      disabled={disabled}
      onClick={() => (hasQuiz ? setConfirming(true) : onGenerate())}
    >
      {hasQuiz ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
      {hasQuiz ? labels.regenerate : labels.generate}
    </button>
  );
}

function PanelToggle({ panel, onPanel, disabled }) {
  const t = useTranslations("Studio.assessments");
  return (
    <>
      <button
        type="button"
        className={cx(ghostBtn, panel === "edit" && "bg-paper-sunken text-ink")}
        aria-pressed={panel === "edit"}
        disabled={disabled}
        onClick={() => onPanel(panel === "edit" ? null : "edit")}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        {t("edit")}
      </button>
      <button
        type="button"
        className={cx(ghostBtn, panel === "preview" && "bg-paper-sunken text-ink")}
        aria-pressed={panel === "preview"}
        disabled={disabled}
        onClick={() => onPanel(panel === "preview" ? null : "preview")}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
        {t("previewAsStudent")}
      </button>
    </>
  );
}

function LessonRow({
  lesson,
  language,
  busy,
  bulkRunning,
  aiConfigured,
  reason,
  panel,
  onPanel,
  onGenerate,
  onDirtyChange,
  onSave,
  onDelete,
}) {
  const t = useTranslations("Studio.assessments");
  const status = busy ? "generating" : !lesson.contentReady && !lesson.quiz ? "noContent" : lesson.quizStatus;
  const stats = lesson.quiz ? quizStats(lesson.quiz) : null;

  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-xs font-medium text-ink-muted">{t("lesson.number", { n: lesson.position + 1 })}</p>
          <p className="mt-0.5 font-medium break-words text-ink">{lesson.title}</p>
          {stats ? (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <span>{t("questionsCount", { count: stats.total })}</span>
              <span aria-hidden="true">·</span>
              <span>{t("lesson.passing", { score: lesson.quiz.passingScore })}</span>
              {Object.entries(stats.byDifficulty).map(([d, n]) =>
                n ? (
                  <span key={d} className="inline-flex items-center gap-1">
                    <DifficultyBadge difficulty={d} />
                    <span className="tabular-nums">×{n}</span>
                  </span>
                ) : null,
              )}
            </p>
          ) : null}
        </div>
        <StatusPill status={status} />
        <div className="flex flex-wrap items-center gap-1">
          {lesson.quiz ? <PanelToggle panel={panel} onPanel={onPanel} disabled={busy} /> : null}
          {lesson.contentReady ? (
            <GenerateButton
              hasQuiz={Boolean(lesson.quiz)}
              busy={busy}
              disabled={!aiConfigured || bulkRunning}
              onGenerate={onGenerate}
              labels={{
                generate: t("lesson.generate"),
                regenerate: t("lesson.regenerate"),
                generating: t("status.generating"),
                confirm: t("lesson.confirmRegenerate"),
                cancel: t("cancel"),
              }}
            />
          ) : null}
        </div>
      </div>

      {!lesson.contentReady && !lesson.quiz ? (
        <p className="px-6 pb-4 text-sm text-ink-muted">{t("lesson.needsContent")}</p>
      ) : null}
      {reason ? <ReasonAlert reason={reason} className="mx-6 mb-4" /> : null}
      {!reason && lesson.quizStatus === "failed" && lesson.quizError ? (
        <p className="mx-6 mb-4 text-sm text-danger">{t("lesson.lastFailed")}</p>
      ) : null}

      {panel && lesson.quiz ? (
        <div className="border-t border-border/60 bg-paper-sunken/40 px-4 py-5 sm:px-6">
          {panel === "edit" ? (
            <>
              <QuizEditor
                quiz={lesson.quiz}
                language={language}
                idPrefix="q"
                onSave={onSave}
                onDirtyChange={onDirtyChange}
              />
              <DeleteQuiz label={t("lesson.delete")} confirmLabel={t("lesson.confirmDelete")} onDelete={onDelete} />
            </>
          ) : (
            <QuizPreview quiz={lesson.quiz} />
          )}
        </div>
      ) : null}
    </li>
  );
}

function DeleteQuiz({ label, confirmLabel, onDelete }) {
  const t = useTranslations("Studio.assessments");
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <div className="mt-4 flex justify-end">
      {confirming ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-soft">{confirmLabel}</span>
          <button
            type="button"
            autoFocus
            disabled={pending}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground disabled:opacity-60"
            onClick={async () => {
              setPending(true);
              await onDelete();
              setPending(false);
              setConfirming(false);
            }}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
            {label}
          </button>
          <button type="button" className={ghostBtn} onClick={() => setConfirming(false)}>
            {t("cancel")}
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-danger transition-colors hover:bg-danger/5"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {label}
        </button>
      )}
    </div>
  );
}

function FinalExamSection({ project, exam, onExamChange: setExam, lessons, aiConfigured, panel, onPanel, onClosePanel, onDirtyChange }) {
  const t = useTranslations("Studio.assessments");
  const [generating, setGenerating] = useState(false);
  const [reason, setReason] = useState(null);
  const withContent = lessons.filter((l) => l.contentReady).length;
  const stats = exam ? quizStats(exam) : null;

  const generate = async () => {
    setGenerating(true);
    setReason(null);
    try {
      const result = await generateFinalExamAction(project.id);
      if (result.ok) setExam(result.finalExam);
      else setReason(result.reason);
    } catch {
      setReason("unknown");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <SectionCard
      icon={GraduationCap}
      title={t("exam.title")}
      subtitle={t("exam.subtitle")}
      action={
        <div className="flex flex-wrap items-center justify-end gap-1">
          {exam ? <PanelToggle panel={panel} onPanel={onPanel} disabled={generating} /> : null}
          <GenerateButton
            hasQuiz={Boolean(exam)}
            busy={generating}
            disabled={!aiConfigured}
            onGenerate={generate}
            labels={{
              generate: t("exam.generate"),
              regenerate: t("exam.regenerate"),
              generating: t("status.generating"),
              confirm: t("exam.confirmRegenerate"),
              cancel: t("cancel"),
            }}
          />
        </div>
      }
    >
      <div className="space-y-4">
        {generating ? (
          <p className="flex items-center gap-2 rounded-2xl bg-warm-50 px-4 py-3 text-sm text-warm-800" aria-live="polite">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            {t("exam.generating")}
          </p>
        ) : null}
        <ReasonAlert reason={reason} />

        {stats ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-soft">
            <span className="font-semibold text-ink">{exam.title}</span>
            <span>{t("questionsCount", { count: stats.total })}</span>
            <span>{t("exam.typeMix", { mcq: stats.byType.mcq, tf: stats.byType.true_false })}</span>
            <span>{t("lesson.passing", { score: exam.passingScore })}</span>
            <span className="inline-flex items-center gap-1.5">
              {Object.entries(stats.byDifficulty).map(([d, n]) =>
                n ? (
                  <span key={d} className="inline-flex items-center gap-1">
                    <DifficultyBadge difficulty={d} />
                    <span className="text-xs tabular-nums">×{n}</span>
                  </span>
                ) : null,
              )}
            </span>
          </div>
        ) : !generating ? (
          <p className="text-sm text-ink-muted">{t("exam.empty")}</p>
        ) : null}

        <p className="text-xs text-ink-muted">{t("exam.contentHint", { ready: withContent, total: lessons.length })}</p>

        {panel && exam ? (
          <div className="rounded-3xl border border-border/70 bg-paper-sunken/40 p-4 sm:p-5">
            {panel === "edit" ? (
              <>
                <QuizEditor
                  quiz={exam}
                  language={project.language}
                  idPrefix="fe"
                  onDirtyChange={onDirtyChange}
                  onSave={async (quiz) => {
                    const result = await saveFinalExamAction(project.id, quiz);
                    if (result.ok) setExam(result.finalExam);
                    return result;
                  }}
                />
                <DeleteQuiz
                  label={t("exam.delete")}
                  confirmLabel={t("exam.confirmDelete")}
                  onDelete={async () => {
                    const result = await deleteFinalExamAction(project.id);
                    if (result.ok) {
                      setExam(null);
                      onClosePanel();
                    } else setReason(result.reason);
                  }}
                />
              </>
            ) : (
              <QuizPreview quiz={exam} />
            )}
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
