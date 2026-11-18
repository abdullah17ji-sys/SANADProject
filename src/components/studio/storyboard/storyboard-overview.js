"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Clapperboard, Clock, Film, Loader2, Pencil, Square, Wand2 } from "lucide-react";
import { STALE_GENERATING_MS } from "@/lib/studio/storyboard/model";
import { generateStoryboardAction } from "@/app/dashboard/studio/[projectId]/storyboard/actions";
import { btnSecondary, cx } from "@/components/courses/ui";
import {
  Notice,
  StoryboardStatusPill,
  failureKey,
  useDurationFormat,
} from "@/components/studio/storyboard/storyboard-ui";

const primary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const small = cx(btnSecondary, "h-9 rounded-full px-3.5 text-[13px]");

/** Display status of a row: no content yet, an interrupted run, or the stored status. */
function displayStatus(row, running, now) {
  if (running) return "generating";
  if (!row.hasContent && !row.sceneCount) return "noContent";
  if (row.storyboardStatus === "generating") {
    const at = Date.parse(row.updatedAt ?? "");
    if (Number.isFinite(at) && now - at >= STALE_GENERATING_MS) return row.sceneCount ? "ready" : "failed";
  }
  if (row.failed && !row.sceneCount) return "failed";
  return row.storyboardStatus;
}

/**
 * The Storyboard tab: one row per lesson (grouped by module) with its storyboard status, timing
 * and actions, plus "generate all missing", which runs lesson by lesson so each request stays
 * within the page's time limit and progress is visible.
 */
export function StoryboardOverview({ projectId, language, aiConfigured, modules, lessons }) {
  const t = useTranslations("Studio.storyboard");
  const tShell = useTranslations("Studio.shell");
  const formatDuration = useDurationFormat();

  // Local results override the server rows until the next server render.
  const [overrides, setOverrides] = useState({});
  const [running, setRunning] = useState(null); // lesson id being generated
  const [errors, setErrors] = useState({});
  const [batch, setBatch] = useState(null); // { done, total, failed }
  const stopRef = useRef(false);
  const [now] = useState(() => Date.now());

  const rows = useMemo(() => lessons.map((l) => ({ ...l, ...overrides[l.id] })), [lessons, overrides]);
  const missing = rows.filter((r) => r.hasContent && !r.sceneCount);
  const ready = rows.filter((r) => r.sceneCount > 0);
  const totalSec = ready.reduce((sum, r) => sum + r.totalSec, 0);
  const busy = running != null;

  const groups = useMemo(() => {
    const byKey = new Map(modules.map((m) => [m.key, { ...m, rows: [] }]));
    const orphans = { key: "__other", title: "", rows: [] };
    for (const row of rows) (byKey.get(row.moduleKey) ?? orphans).rows.push(row);
    return [...byKey.values(), orphans].filter((g) => g.rows.length);
  }, [modules, rows]);

  async function runOne(row) {
    setRunning(row.id);
    setErrors((e) => ({ ...e, [row.id]: null }));
    try {
      const result = await generateStoryboardAction(row.id);
      if (result.ok) {
        setOverrides((o) => ({
          ...o,
          [row.id]: {
            storyboardStatus: "ready",
            sceneCount: result.lesson.sceneCount,
            totalSec: result.lesson.totalSec,
            updatedAt: result.lesson.updatedAt,
            failed: false,
          },
        }));
        return true;
      }
      setErrors((e) => ({ ...e, [row.id]: failureKey(result) }));
      if (!row.sceneCount) setOverrides((o) => ({ ...o, [row.id]: { storyboardStatus: "failed", failed: true } }));
      return result.reason === "not_configured" ? null : false;
    } catch {
      setErrors((e) => ({ ...e, [row.id]: "errors.unknown" }));
      return false;
    } finally {
      setRunning(null);
    }
  }

  async function runMissing() {
    const queue = missing;
    stopRef.current = false;
    let failed = 0;
    setBatch({ done: 0, total: queue.length, failed: 0, current: queue[0]?.title });
    for (let i = 0; i < queue.length; i++) {
      if (stopRef.current) break;
      setBatch({ done: i, total: queue.length, failed, current: queue[i].title });
      const ok = await runOne(queue[i]);
      if (ok === null) break; // not configured: no point continuing
      if (!ok) failed++;
    }
    setBatch((b) => (b ? { ...b, finished: true, failed, current: null } : b));
  }

  return (
    <div className="space-y-6">
      <section className="shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised">
        <div className="flex flex-wrap items-start justify-between gap-6 p-6 sm:p-8">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warm-50 text-warm-800">
              <Clapperboard className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-2xl leading-tight tracking-tight text-ink">{t("title")}</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-ink-muted">{t("subtitle")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {batch && !batch.finished ? (
              <button type="button" className={cx(btnSecondary, "rounded-full")} onClick={() => (stopRef.current = true)}>
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                {t("actions.stop")}
              </button>
            ) : null}
            <button type="button" className={primary} disabled={busy || !aiConfigured || missing.length === 0} onClick={runMissing}>
              {batch && !batch.finished ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
              {t("actions.generateMissing", { count: missing.length })}
            </button>
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-border/60 sm:grid-cols-3">
          <div className="px-6 py-4 sm:px-8">
            <dt className="text-xs font-medium text-ink-muted">{t("stats.storyboards")}</dt>
            <dd className="mt-1 font-display text-2xl text-ink tabular-nums">
              {t("stats.ofTotal", { done: ready.length, total: rows.length })}
            </dd>
          </div>
          <div className="border-s border-border/60 px-6 py-4 sm:px-8">
            <dt className="text-xs font-medium text-ink-muted">{t("stats.scenes")}</dt>
            <dd className="mt-1 font-display text-2xl text-ink tabular-nums">
              {ready.reduce((sum, r) => sum + r.sceneCount, 0)}
            </dd>
          </div>
          <div className="col-span-2 border-t border-border/60 px-6 py-4 sm:col-span-1 sm:border-s sm:border-t-0 sm:px-8">
            <dt className="text-xs font-medium text-ink-muted">{t("stats.runtime")}</dt>
            <dd className="mt-1 font-display text-2xl text-ink tabular-nums">{formatDuration(totalSec)}</dd>
          </div>
        </dl>
      </section>

      {!aiConfigured ? <Notice tone="notice">{tShell("notConfigured")}</Notice> : null}

      {batch ? (
        <div role="status" aria-live="polite" className="shadow-soft space-y-2 rounded-2xl border border-border bg-paper-raised px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-ink">
              {batch.finished
                ? t("batch.finished", { done: batch.total - batch.failed, failed: batch.failed })
                : t("batch.progress", { current: batch.done + 1, total: batch.total })}
            </span>
            {batch.current ? (
              <span className="truncate text-ink-muted" lang={language}>
                {batch.current}
              </span>
            ) : null}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-paper-sunken">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500"
              style={{ width: `${Math.round(((batch.finished ? batch.total : batch.done) / Math.max(1, batch.total)) * 100)}%` }}
            />
          </div>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
            <Film className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-base font-semibold text-ink">{t("emptyTitle")}</p>
          <p className="mt-1 max-w-sm text-sm text-ink-muted">{t("emptyBody")}</p>
          <Link href={`/dashboard/studio/${projectId}/syllabus`} className={cx(small, "mt-5")}>
            {t("actions.goToSyllabus")}
          </Link>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised">
            {group.title ? (
              <h3 className="border-b border-border/60 px-6 py-4 font-display text-lg leading-tight text-ink" lang={language}>
                {group.title}
              </h3>
            ) : null}
            <ul className="divide-y divide-border/60">
              {group.rows.map((row) => {
                const status = displayStatus(row, running === row.id, now);
                const err = errors[row.id];
                return (
                  <li key={row.id} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-paper-sunken text-xs font-bold text-ink-soft tabular-nums">
                        {row.position + 1}
                      </span>
                      <div className="min-w-0 space-y-1.5">
                        <p className="font-semibold break-words text-ink" lang={language}>
                          {row.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <StoryboardStatusPill status={status} />
                          {row.sceneCount ? (
                            <>
                              <span className="inline-flex items-center gap-1">
                                <Clapperboard className="h-3 w-3" aria-hidden="true" />
                                {t("sceneCount", { count: row.sceneCount })}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {formatDuration(row.totalSec)}
                              </span>
                            </>
                          ) : !row.hasContent ? (
                            <span>{t("needsContentShort")}</span>
                          ) : null}
                        </div>
                        {err ? <p role="alert" className="text-xs text-danger">{t(err)}</p> : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                      {row.sceneCount || row.hasContent ? (
                        <Link href={`/dashboard/studio/${projectId}/storyboard/${row.id}`} className={small}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          {row.sceneCount ? t("actions.edit") : t("actions.open")}
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        className={small}
                        disabled={busy || !aiConfigured || !row.hasContent || status === "generating"}
                        onClick={() => {
                          if (row.sceneCount && !window.confirm(t("confirmRegenerate"))) return;
                          setBatch(null);
                          runOne(row);
                        }}
                      >
                        {running === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        {row.sceneCount ? t("actions.regenerate") : t("actions.generate")}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
