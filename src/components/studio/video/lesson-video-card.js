"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Clock,
  Download,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  VolumeX,
} from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";
import { LessonPlayer } from "@/components/studio/video/players";
import {
  cancelRenderAction,
  loadPreviewAction,
  refreshVideoAction,
  requestRenderAction,
} from "@/app/dashboard/studio/[projectId]/video/actions";
import {
  POLL_INTERVAL_MS,
  QUEUED_HINT_AFTER_POLLS,
  formatDuration,
  isActiveJob,
  lessonVideoState,
  narrationState,
  renderPhase,
} from "@/lib/studio/video/status";

const btnPrimary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const btnSecondary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-paper px-5 text-sm font-semibold text-ink transition-colors hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Polls GET /api/studio/render/<jobId> every 3s while the job is queued/running.
 * Returns the live job + video and how many polls the job has spent queued.
 */
function useRenderJob(initialJob, initialVideo) {
  const [job, setJob] = useState(initialJob);
  const [video, setVideo] = useState(initialVideo);
  const [queuedPolls, setQueuedPolls] = useState(0);
  const jobId = job?.id ?? null;
  const active = isActiveJob(job);

  useEffect(() => {
    if (!jobId || !active) return undefined;
    let cancelled = false;
    let timer = null;
    const poll = async () => {
      try {
        const res = await fetch(`/api/studio/render/${jobId}`, { cache: "no-store" });
        const data = res.ok ? await res.json() : null;
        if (cancelled) return;
        if (data?.ok) {
          setJob(data.job);
          if (data.video) setVideo(data.video);
          setQueuedPolls((n) => (data.job.status === "queued" ? n + 1 : 0));
          if (!isActiveJob(data.job)) return; // finished: stop polling
        }
      } catch {
        // network hiccup: keep polling
      }
      if (!cancelled) timer = setTimeout(poll, POLL_INTERVAL_MS);
    };
    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [jobId, active]);

  return { job, setJob, video, setVideo, queuedPolls, setQueuedPolls };
}

function StatusPill({ state, progress }) {
  const t = useTranslations("Studio.video");
  const tone = {
    not_ready: "bg-paper-sunken text-ink-muted",
    ready: "bg-info/15 text-info",
    queued: "bg-warm-50 text-warm-800",
    running: "bg-warm-50 text-warm-800",
    rendered: "bg-success/15 text-success",
    failed: "bg-danger/10 text-danger",
  }[state];
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold",
        tone,
      )}
    >
      {state === "running" || state === "queued" ? (
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
      ) : null}
      {t(`status.${state}`, { progress: progress ?? 0 })}
    </span>
  );
}

function CheckItem({ state, children, action }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "partial" ? CircleDashed : AlertCircle;
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Icon
        className={cx(
          "h-4 w-4 shrink-0",
          state === "ok" ? "text-success" : state === "partial" ? "text-warm-600" : "text-ink-faint",
        )}
        aria-hidden="true"
      />
      <span className={state === "ok" ? "text-ink" : "text-ink-soft"}>{children}</span>
      {action}
    </li>
  );
}

/**
 * One lesson on the Video tab: readiness checklist, preview, render, progress, download.
 * @param {{ lesson: object, number: number, base: string }} props
 */
export function LessonVideoCard({ lesson, number, base }) {
  const t = useTranslations("Studio.video");
  const locale = useLocale();
  const { job, setJob, video, setVideo, queuedPolls, setQueuedPolls } = useRenderJob(
    lesson.job,
    lesson.video,
  );
  const [preview, setPreview] = useState({ open: false, status: "idle" });
  const [actionError, setActionError] = useState(null);
  const [, startPreview] = useTransition();
  const [pending, startTransition] = useTransition();
  const refreshedRef = useRef(false);

  const state = lessonVideoState({ storyboardReady: lesson.storyboardReady, job, video });
  const active = isActiveJob(job);
  const narration = narrationState(lesson.narratedCount, lesson.sceneCount);
  const title = lesson.title || t("lesson.untitled");

  const togglePreview = () => {
    if (preview.open) {
      setPreview((p) => ({ ...p, open: false }));
      return;
    }
    if (preview.status === "ready") {
      setPreview((p) => ({ ...p, open: true }));
      return;
    }
    setPreview({ open: true, status: "loading" });
    startPreview(async () => {
      const res = await loadPreviewAction(lesson.id);
      setPreview(
        res.ok
          ? { open: true, status: "ready", props: res.props, stats: res.stats }
          : { open: true, status: "error", reason: res.reason },
      );
    });
  };

  const render = () => {
    setActionError(null);
    startTransition(async () => {
      const res = await requestRenderAction(lesson.id);
      if (res.ok) {
        setQueuedPolls(0);
        setJob(res.job);
      } else {
        setActionError(res.reason);
      }
    });
  };

  const cancel = () => {
    if (!job) return;
    setActionError(null);
    startTransition(async () => {
      const res = await cancelRenderAction(job.id);
      if (res.ok) setJob(res.job);
      else setActionError(res.reason);
    });
  };

  // Signed URLs expire after 6h: re-sign once if the browser cannot load the video.
  const onVideoError = () => {
    const jobId = video?.jobId ?? (job?.status === "succeeded" ? job.id : null);
    if (refreshedRef.current || !jobId) return;
    refreshedRef.current = true;
    startTransition(async () => {
      const res = await refreshVideoAction(jobId);
      if (res.ok && res.video) setVideo(res.video);
    });
  };

  const silentScenes = preview.stats ? preview.stats.scenes - preview.stats.narrated : 0;

  return (
    <article className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-paper-sunken font-display text-base text-ink">
            {number}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
              {t("lesson.number", { number })}
            </p>
            <h3 className="mt-0.5 font-display text-xl leading-snug break-words text-ink">{title}</h3>
          </div>
        </div>
        <StatusPill state={state} progress={job?.progress} />
      </header>

      <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
        <CheckItem
          state={lesson.storyboardReady ? "ok" : "missing"}
          action={
            lesson.storyboardReady ? null : (
              <Link href={`${base}/storyboard`} className="text-xs font-semibold text-primary hover:underline">
                {t("check.openStoryboard")}
              </Link>
            )
          }
        >
          {lesson.storyboardReady
            ? t("check.storyboard", { count: lesson.sceneCount })
            : t("check.storyboardMissing")}
        </CheckItem>
        <CheckItem
          state={narration === "complete" ? "ok" : narration === "partial" ? "partial" : "missing"}
          action={
            lesson.storyboardReady && narration !== "complete" ? (
              <Link href={`${base}/voice`} className="text-xs font-semibold text-primary hover:underline">
                {t("check.openVoice")}
              </Link>
            ) : null
          }
        >
          {lesson.sceneCount
            ? t("check.narration", { done: lesson.narratedCount, total: lesson.sceneCount })
            : t("check.narrationNone")}
        </CheckItem>
        <CheckItem state={video ? "ok" : "missing"}>
          {video
            ? t("check.rendered", { duration: formatDuration(video.durationMs) })
            : lesson.storyboardReady
              ? t("check.estimate", { duration: formatDuration(lesson.estimatedSec * 1000) })
              : t("check.notRendered")}
        </CheckItem>
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={togglePreview}
          disabled={!lesson.storyboardReady || preview.status === "loading"}
          aria-expanded={preview.open}
          className={btnSecondary}
        >
          {preview.status === "loading" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : preview.open ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
          {preview.open ? t("actions.hidePreview") : t("actions.preview")}
        </button>
        {active ? (
          <button type="button" onClick={cancel} disabled={pending} className={btnSecondary}>
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            {t("actions.cancel")}
          </button>
        ) : (
          <button
            type="button"
            onClick={render}
            disabled={!lesson.storyboardReady || pending}
            className={btnPrimary}
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : video ? (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Film className="h-4 w-4" aria-hidden="true" />
            )}
            {video ? t("actions.rerender") : t("actions.render")}
          </button>
        )}
        {video ? (
          <a href={video.downloadUrl} download className={btnSecondary}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t("actions.download")}
          </a>
        ) : null}
      </div>

      {actionError ? (
        <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t(`errors.${actionError}`)}
        </p>
      ) : null}

      {active ? (
        <div className="mt-5 rounded-2xl border border-border bg-paper p-4" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 font-medium text-ink">
              {job.status === "queued" ? (
                <Clock className="h-4 w-4 text-warm-600" aria-hidden="true" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-warm-600" aria-hidden="true" />
              )}
              {job.status === "queued" ? t("job.queued") : t(`job.phase.${renderPhase(job.progress)}`)}
            </span>
            <span className="font-mono text-xs text-ink-muted tabular-nums">{job.progress}%</span>
          </div>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-paper-sunken"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={job.progress}
            aria-label={t("job.progressLabel")}
          >
            <div
              className="h-full rounded-full bg-ink transition-[width] duration-700 ease-out"
              style={{ width: `${Math.max(job.status === "queued" ? 0 : 3, job.progress)}%` }}
            />
          </div>
          {job.status === "queued" && queuedPolls >= QUEUED_HINT_AFTER_POLLS ? (
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">{t("job.queuedLong")}</p>
          ) : null}
        </div>
      ) : null}

      {!active && job?.status === "failed" ? (
        <div role="alert" className="mt-5 rounded-2xl border border-danger/30 bg-danger/5 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("job.failed")}
          </p>
          {/* The technical reason stays in studio_jobs.error for support; the user gets a plain message. */}
          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{t("errors.failed")}</p>
        </div>
      ) : null}
      {!active && job?.status === "cancelled" && !video ? (
        <p className="mt-4 text-xs text-ink-muted">{t("job.cancelled")}</p>
      ) : null}

      {preview.open ? (
        <div className="mt-5 space-y-3">
          {preview.status === "error" ? (
            <p role="alert" className="flex items-center gap-2 rounded-2xl bg-danger/5 p-4 text-sm text-danger">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t(`errors.${preview.reason}`)}
            </p>
          ) : preview.status === "ready" ? (
            <>
              <LessonPlayer props={preview.props} label={title} errorLabel={t("preview.error")} />
              {silentScenes > 0 ? (
                <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                  <VolumeX className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t("preview.silent", { count: silentScenes, total: preview.stats.scenes })}
                </p>
              ) : (
                <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                  <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t("preview.narrated")}
                </p>
              )}
            </>
          ) : (
            <div className="flex aspect-video w-full items-center justify-center rounded-[1.5rem] border border-border bg-paper-sunken">
              <Loader2 className="h-6 w-6 animate-spin text-ink-muted" aria-hidden="true" />
              <span className="sr-only">{t("preview.loading")}</span>
            </div>
          )}
        </div>
      ) : null}

      {video ? (
        <div className="mt-5 space-y-2">
          <p className="text-xs font-semibold tracking-[0.12em] text-ink-muted uppercase">
            {t("video.title")}
          </p>
          <video
            key={video.url}
            src={video.url}
            controls
            preload="metadata"
            playsInline
            onError={onVideoError}
            className="aspect-video w-full rounded-[1.5rem] border border-border bg-ink"
          />
          <p className="text-xs text-ink-muted">
            {t("video.meta", {
              date: formatDate(video.createdAt, locale),
              duration: formatDuration(video.durationMs),
            })}
          </p>
        </div>
      ) : null}
    </article>
  );
}
