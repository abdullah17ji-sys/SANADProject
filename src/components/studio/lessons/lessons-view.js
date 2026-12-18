"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowUpRight,
  BookOpenText,
  Clock,
  ListTree,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Wand2,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import { generateLessonContentAction } from "@/app/dashboard/studio/[projectId]/lessons/actions";
import {
  countByStatus,
  displayStatus,
  errorReason,
  groupLessonsByModule,
  needsContent,
  toListLesson,
} from "@/lib/studio/lessons/status";
import { btnGhost, btnInk, btnSmall, Notice, panel, StatusChip, useNow, useReasonText } from "@/components/studio/lessons/ui";

/** Reasons after which continuing a bulk run is pointless: every next lesson would fail too. */
const FATAL = new Set(["not_configured", "unauthenticated", "forbidden"]);
const POLL_MS = 8000;

async function callGenerate(lessonId) {
  try {
    return await generateLessonContentAction(lessonId);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Lessons tab: lessons grouped by module with content status, per-lesson generate, and a
 * sequential "Write module N" run (one module at a time, reviewed before the next) (one Server Action call per lesson) with progress and
 * cancel.
 *
 * @param {{
 *   projectId: string, language: "ar" | "en", syllabus: object | null,
 *   lessons: Array<ReturnType<typeof toListLesson>>, aiConfigured: boolean,
 * }} props
 */
export function LessonsView({ projectId, language, syllabus, lessons: initialLessons, aiConfigured }) {
  const t = useTranslations("Studio.lessons");
  const locale = useLocale();
  const router = useRouter();
  const reasonText = useReasonText();
  const base = `/dashboard/studio/${projectId}`;

  const [lessons, setLessons] = useState(initialLessons);
  const [busy, setBusy] = useState(() => new Set()); // lesson ids with a call in flight
  const [run, setRun] = useState(null); // { queue: string[], index, done, failed, cancelling, finished, stoppedBy }
  const [rowErrors, setRowErrors] = useState({}); // lessonId -> reason
  const cancelRef = useRef(false);
  const running = Boolean(run && !run.finished);

  // Fresh server data (router.refresh / navigation) replaces local state unless we are mid-run.
  const [seen, setSeen] = useState(initialLessons);
  if (seen !== initialLessons && !running && busy.size === 0) {
    setSeen(initialLessons);
    setLessons(initialLessons);
  }

  const now = useNow();
  const counts = countByStatus(lessons, now);
  const groups = useMemo(() => groupLessonsByModule(syllabus, lessons), [syllabus, lessons]);
  // Lessons no longer in the syllabus (no `entry`) can't be generated (the service answers "invalid").
  // Step by step: the bulk button writes ONE module at a time (the first with missing lessons),
  // so the instructor reviews a module before moving on.
  const nextModuleIndex = groups.findIndex(
    (g) => g.module && g.lessons.some((x) => x.entry && needsContent(x.row, now)),
  );
  const nextModuleMissing =
    nextModuleIndex >= 0
      ? groups[nextModuleIndex].lessons.filter((x) => x.entry && needsContent(x.row, now)).map((x) => x.row)
      : [];
  const nf = useMemo(() => new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en"), [locale]);

  const merge = useCallback((lessonId, patch) => {
    setLessons((list) => list.map((l) => (l.id === lessonId ? { ...l, ...patch } : l)));
  }, []);

  const generateOne = useCallback(
    async (lessonId) => {
      setBusy((s) => new Set(s).add(lessonId));
      setRowErrors((e) => {
        const next = { ...e };
        delete next[lessonId];
        return next;
      });
      merge(lessonId, { contentStatus: "generating", updatedAt: new Date().toISOString() });
      const result = await callGenerate(lessonId);
      if (result.ok) {
        merge(lessonId, toListLesson(result.lesson));
      } else {
        setRowErrors((e) => ({ ...e, [lessonId]: result.reason }));
        // The server already recorded the outcome; mirror it until the next refresh.
        setLessons((list) =>
          list.map((l) =>
            l.id === lessonId
              ? { ...l, contentStatus: l.hasContent ? "ready" : result.reason === "not_configured" ? "empty" : "failed" }
              : l,
          ),
        );
      }
      setBusy((s) => {
        const next = new Set(s);
        next.delete(lessonId);
        return next;
      });
      return result;
    },
    [merge],
  );

  async function generateNextModule() {
    const queue = nextModuleMissing.map((l) => l.id);
    if (!queue.length) return;
    cancelRef.current = false;
    let done = 0;
    let failed = 0;
    let stoppedBy = null;
    setRun({ queue, index: 0, done, failed, cancelling: false, finished: false, stoppedBy });
    for (let i = 0; i < queue.length; i++) {
      if (cancelRef.current) break;
      setRun((r) => ({ ...r, index: i }));
      const result = await generateOne(queue[i]);
      if (result.ok) done++;
      else failed++;
      setRun((r) => ({ ...r, done, failed }));
      if (!result.ok && FATAL.has(result.reason)) {
        stoppedBy = result.reason;
        break;
      }
    }
    setRun((r) => ({ ...r, done, failed, finished: true, stoppedBy, cancelled: cancelRef.current }));
    router.refresh();
  }

  function cancelRun() {
    cancelRef.current = true;
    setRun((r) => (r ? { ...r, cancelling: true } : r));
  }

  async function generateSingle(lessonId) {
    await generateOne(lessonId);
    router.refresh();
  }

  // Warn before leaving while lessons are being written from this tab.
  useEffect(() => {
    if (!running) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [running]);

  // Someone else (another tab, the pipeline) is writing lessons: refresh until they finish.
  const othersGenerating = lessons.some(
    (l) => displayStatus(l, now) === "generating" && !busy.has(l.id),
  );
  useEffect(() => {
    if (!othersGenerating || running) return undefined;
    const id = window.setInterval(() => router.refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [othersGenerating, running, router]);

  if (!syllabus?.modules?.length || lessons.length === 0) {
    return <NoSyllabus base={base} hasSyllabus={Boolean(syllabus?.modules?.length)} />;
  }

  const percent = counts.total ? Math.round((counts.ready / counts.total) * 100) : 0;
  const runTotal = run?.queue.length ?? 0;
  const runCurrent = run ? lessons.find((l) => l.id === run.queue[run.index]) : null;

  return (
    <div className="space-y-6">
      {!aiConfigured ? <Notice tone="warning" title={t("notConfigured.title")}>{t("notConfigured.body")}</Notice> : null}

      <section className={cx(panel, "space-y-5")} aria-labelledby="lessons-progress-heading">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h2 id="lessons-progress-heading" className="font-display text-2xl tracking-tight text-ink">
              {t("heading")}
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-ink-soft">{t("intro")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {running ? (
              <button
                type="button"
                onClick={cancelRun}
                disabled={run.cancelling}
                className={btnGhost}
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                {run.cancelling ? t("bulk.stopping") : t("bulk.cancel")}
              </button>
            ) : (
              <button
                type="button"
                onClick={generateNextModule}
                disabled={!aiConfigured || nextModuleMissing.length === 0 || busy.size > 0}
                className={btnInk}
              >
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                {nextModuleMissing.length
                  ? t("bulk.startModule", {
                      module: nf.format(nextModuleIndex + 1),
                      count: nf.format(nextModuleMissing.length),
                    })
                  : t("bulk.allDone")}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold text-ink">
              {t("progress", { ready: nf.format(counts.ready), total: nf.format(counts.total) })}
            </span>
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
              {counts.failed ? <span className="text-danger">{t("counts.failed", { count: counts.failed })}</span> : null}
              {counts.generating ? <span>{t("counts.generating", { count: counts.generating })}</span> : null}
              {counts.empty ? <span>{t("counts.empty", { count: counts.empty })}</span> : null}
            </span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-paper-sunken"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={t("progressLabel")}
          >
            <div className="h-full rounded-full bg-success transition-[width] duration-500" style={{ width: `${percent}%` }} />
          </div>
        </div>

        {run ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-paper-sunken px-4 py-3 text-sm"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-warm-700" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-ink">
                    {t("bulk.running", { current: nf.format(run.index + 1), total: nf.format(runTotal) })}
                  </span>
                  {runCurrent ? <span className="block truncate text-ink-muted">{runCurrent.title}</span> : null}
                </span>
                <span className="text-xs text-ink-muted">{t("bulk.keepOpen")}</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-ink">
                  {t(run.cancelled ? "bulk.cancelled" : "bulk.finished", {
                    done: nf.format(run.done),
                    failed: nf.format(run.failed),
                  })}
                  {run.stoppedBy ? <span className="block text-danger">{reasonText(run.stoppedBy)}</span> : null}
                </span>
                <button type="button" className={btnSmall} onClick={() => setRun(null)}>
                  {t("bulk.dismiss")}
                </button>
              </>
            )}
          </div>
        ) : null}
      </section>

      <ol className="space-y-5">
        {groups.map((group, g) => (
          <li key={group.module?.id ?? "orphans"} className={cx(panel, "p-0 sm:p-0")}>
            <header className="flex flex-wrap items-start gap-3 border-b border-border px-5 py-4 sm:px-7">
              <span className="inline-flex min-h-11 min-w-8 items-center justify-center rounded-full bg-ink px-2 text-xs font-bold text-paper">
                {group.module ? nf.format(g + 1) : "?"}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-ink">
                  {group.module ? group.module.title : t("orphans.title")}
                </h3>
                <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted">
                  {group.module ? group.module.summary : t("orphans.body")}
                </p>
              </div>
              <span className="text-xs font-medium text-ink-muted">
                {t("moduleProgress", {
                  ready: nf.format(group.lessons.filter((x) => displayStatus(x.row, now) === "ready").length),
                  total: nf.format(group.lessons.length),
                })}
              </span>
            </header>
            <ul className="divide-y divide-border">
              {group.lessons.map(({ row, entry, number }) => (
                <LessonRow
                  key={row.id}
                  href={`${base}/lessons/${row.id}`}
                  lesson={row}
                  entry={entry}
                  number={nf.format(number)}
                  status={displayStatus(row, now)}
                  pending={busy.has(row.id)}
                  disabled={!aiConfigured || running || busy.has(row.id) || !entry}
                  error={rowErrors[row.id] ?? (displayStatus(row, now) === "failed" ? errorReason(row.error) : null)}
                  onGenerate={() => generateSingle(row.id)}
                  language={language}
                />
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

function LessonRow({ href, lesson, entry, number, status, pending, disabled, error, onGenerate, language }) {
  const t = useTranslations("Studio.lessons");
  const reasonText = useReasonText();
  const showError = Boolean(error) && !pending;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 sm:px-7">
      <span className="w-6 shrink-0 text-center text-xs font-semibold text-ink-muted tabular-nums">{number}</span>
      <div className="min-w-0 flex-1 basis-56">
        <Link
          href={href}
          className="block truncate font-medium text-ink hover:underline"
          lang={language}
          dir="auto"
        >
          {lesson.title}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
          {entry ? <span>{t(`kind.${entry.kind}`)}</span> : <span>{t("notInSyllabus")}</span>}
          {entry ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {t("minutes", { count: entry.durationMinutes })}
            </span>
          ) : null}
          {lesson.readingMinutes ? (
            <span className="inline-flex items-center gap-1">
              <BookOpenText className="h-3 w-3" aria-hidden="true" />
              {t("readingMinutes", { count: lesson.readingMinutes })}
            </span>
          ) : null}
        </p>
        {showError ? <p className="mt-1 line-clamp-2 text-xs text-danger">{reasonText(error)}</p> : null}
      </div>
      <StatusChip status={pending ? "generating" : status} />
      <div className="flex items-center gap-2">
        {status !== "ready" || !lesson.hasContent ? (
          <button type="button" className={btnSmall} onClick={onGenerate} disabled={disabled}>
            {status === "failed" ? (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {status === "failed" ? t("actions.retry") : t("actions.generate")}
          </button>
        ) : null}
        <Link href={href} className={btnSmall}>
          {t("actions.open")}
          <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

function NoSyllabus({ base, hasSyllabus }) {
  const t = useTranslations("Studio.lessons");
  return (
    <section className={cx(panel, "flex flex-col items-center gap-4 px-6 py-14 text-center")}>
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-warm-50 text-warm-800">
        <ListTree className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="max-w-md space-y-1.5">
        <h2 className="font-display text-2xl tracking-tight text-ink">
          {hasSyllabus ? t("noLessons.title") : t("noSyllabus.title")}
        </h2>
        <p className="text-sm leading-relaxed text-ink-soft">
          {hasSyllabus ? t("noLessons.body") : t("noSyllabus.body")}
        </p>
      </div>
      <Link href={`${base}/syllabus`} className={btnInk}>
        <ListTree className="h-4 w-4" aria-hidden="true" />
        {t("noSyllabus.cta")}
      </Link>
    </section>
  );
}
