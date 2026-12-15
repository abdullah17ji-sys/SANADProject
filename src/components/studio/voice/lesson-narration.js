"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Clock,
  Loader2,
  RefreshCw,
  Wand2,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import { formatDuration } from "@/components/studio/voice/format";
import { stripAudioTags } from "@/lib/elevenlabs/audio-tags";
import { generateNarrationAction, lessonNarrationAction } from "@/app/dashboard/studio/[projectId]/voice/actions";

/**
 * One lesson row: narration progress, Generate / Regenerate, and (expanded) a player per scene
 * with its caption words highlighted as the audio plays.
 */
export function LessonNarration({ projectId, lesson, index, language, canGenerate, blockedReason, onError, registerRunner }) {
  const t = useTranslations("Studio.voice");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null); // { media, scenes, summary }
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState(null);

  const summary = detail?.summary ?? lesson.summary;
  const { total, ready, outdated, failed, durationMs } = summary;
  const complete = total > 0 && ready === total && outdated === 0;
  const started = ready > 0 || failed > 0;
  const pct = total ? Math.round(((ready - outdated) / total) * 100) : 0;

  const loadDetail = useCallback(async () => {
    setLoadingDetail(true);
    const res = await lessonNarrationAction(lesson.id);
    setLoadingDetail(false);
    if (res.ok) setDetail(res);
    else onError(res.reason);
  }, [lesson.id, onError]);

  const run = useCallback(
    (force) =>
      new Promise((resolve) => {
        setMessage(null);
        startTransition(async () => {
          const res = await generateNarrationAction(projectId, lesson.id, { force });
          if (res.ok) {
            setMessage(t("lessons.result", { generated: res.generated, skipped: res.skipped, failed: res.failed }));
          } else {
            onError(res.detail || res.reason);
          }
          if (open || res.ok) {
            const fresh = await lessonNarrationAction(lesson.id);
            if (fresh.ok) setDetail(fresh);
          }
          resolve(res);
        });
      }),
    [projectId, lesson.id, open, onError, t],
  );

  // Lets the parent's "Narrate all lessons" drive this row.
  useEffect(() => registerRunner?.(lesson.id, () => run(false)), [registerRunner, lesson.id, run]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !detail) loadDetail();
  };

  const disabled = !canGenerate || !lesson.hasStoryboard || pending;

  return (
    <li className="rounded-3xl border border-border bg-paper-raised">
      <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paper-sunken text-sm font-semibold text-ink-soft tabular-nums">
          {new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en").format(index + 1)}
        </span>
        <div className="min-w-[12rem] flex-1">
          <p className="font-semibold text-ink" dir="auto">
            {lesson.title}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            {lesson.hasStoryboard ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  {complete ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t("lessons.scenes", { ready, total })}
                </span>
                {durationMs ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDuration(durationMs, locale)}
                  </span>
                ) : null}
                {outdated ? (
                  <span className="rounded-full bg-warm-50 px-2 py-0.5 font-semibold text-warm-800">
                    {t("lessons.outdated", { count: outdated })}
                  </span>
                ) : null}
                {failed ? (
                  <span className="rounded-full bg-danger/10 px-2 py-0.5 font-semibold text-danger">
                    {t("lessons.failed", { count: failed })}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {t("lessons.noStoryboard")}
              </span>
            )}
          </div>
          {lesson.hasStoryboard ? (
            <div className="mt-2.5 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-paper-sunken">
              <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${pct}%` }} />
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {started ? (
            <button
              type="button"
              onClick={() => run(true)}
              disabled={disabled}
              title={blockedReason || undefined}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-3.5 text-sm font-semibold text-ink hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("lessons.regenerate")}
            </button>
          ) : null}
          {!complete ? (
            <button
              type="button"
              onClick={() => run(false)}
              disabled={disabled}
              title={blockedReason || undefined}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
              {pending ? t("lessons.generating") : started ? t("lessons.update") : t("lessons.generate")}
            </button>
          ) : pending ? (
            <span className="inline-flex h-9 items-center gap-2 px-2 text-sm font-semibold text-ink-soft">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t("lessons.generating")}
            </span>
          ) : null}
          {lesson.hasStoryboard ? (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-label={open ? t("lessons.hide") : t("lessons.show")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-paper-sunken hover:text-ink"
            >
              <ChevronDown className={cx("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {message ? <p className="w-full text-xs text-ink-muted" role="status">{message}</p> : null}
      </div>

      {open ? (
        <div className="border-t border-border p-4 sm:p-5">
          {loadingDetail && !detail ? (
            <p className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t("lessons.loadingScenes")}
            </p>
          ) : detail ? (
            <ol className="space-y-3">
              {detail.scenes.map((scene, i) => (
                <SceneRow
                  key={scene.id}
                  scene={scene}
                  number={i + 1}
                  media={detail.media.find((m) => m.sceneId === scene.id) ?? null}
                  language={language}
                />
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function SceneRow({ scene, number, media, language }) {
  const t = useTranslations("Studio.voice");
  const locale = useLocale();
  const status = media?.status ?? "none";

  return (
    <li className="rounded-2xl bg-paper p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
          {t("lessons.scene", { n: number })}
          {scene.heading ? <span className="ms-2 font-medium tracking-normal normal-case text-ink-soft" dir="auto">· {scene.heading}</span> : null}
        </p>
        <span
          className={cx(
            "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            status === "ready" && media?.upToDate && "bg-success/10 text-success",
            status === "ready" && !media?.upToDate && "bg-warm-50 text-warm-800",
            status === "failed" && "bg-danger/10 text-danger",
            (status === "generating" || status === "pending") && "bg-info/10 text-info",
            status === "none" && "bg-paper-sunken text-ink-muted",
          )}
        >
          {status === "ready" && !media?.upToDate ? t("status.outdated") : t(`status.${status}`)}
          {status === "ready" && media?.durationMs ? ` · ${formatDuration(media.durationMs, locale)}` : null}
        </span>
      </div>
      {media?.status === "ready" && media.url ? (
        <CaptionedAudio src={media.url} words={media.words} fallback={stripAudioTags(scene.narration)} language={language} />
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-ink-soft" dir={language === "ar" ? "rtl" : "ltr"}>
          {stripAudioTags(scene.narration)}
        </p>
      )}
      {/* The technical reason stays in studio_media.error; the user gets a plain message. */}
      {media?.status === "failed" ? (
        <p className="mt-2 text-xs text-danger">{t("sceneFailed")}</p>
      ) : null}
    </li>
  );
}

/** <audio> + the narration words, the spoken one highlighted (karaoke style). */
function CaptionedAudio({ src, words, fallback, language }) {
  const audioRef = useRef(null);
  const [nowMs, setNowMs] = useState(-1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    let frame = 0;
    const tick = () => {
      setNowMs(audio.currentTime * 1000);
      if (!audio.paused) frame = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const onStop = () => {
      cancelAnimationFrame(frame);
      setNowMs(audio.currentTime * 1000);
    };
    const onEnded = () => {
      cancelAnimationFrame(frame);
      setNowMs(-1);
    };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onStop);
    audio.addEventListener("seeked", onStop);
    audio.addEventListener("ended", onEnded);
    return () => {
      cancelAnimationFrame(frame);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onStop);
      audio.removeEventListener("seeked", onStop);
      audio.removeEventListener("ended", onEnded);
    };
  }, []);

  const seek = (ms) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = ms / 1000;
    audio.play().catch(() => {});
  };

  return (
    <div className="mt-3 space-y-3">
      <audio ref={audioRef} src={src} controls preload="none" className="h-10 w-full" />
      <p className="text-[15px] leading-loose text-ink-soft" dir={language === "ar" ? "rtl" : "ltr"}>
        {words?.length
          ? words.map((w, i) => {
              const active = nowMs >= w.startMs && nowMs < w.endMs;
              return (
                <span key={i}>
                  <button
                    type="button"
                    onClick={() => seek(w.startMs)}
                    className={cx(
                      "rounded px-0.5 transition-colors",
                      active ? "bg-ink text-paper" : nowMs > w.endMs ? "text-ink" : "hover:bg-paper-sunken",
                    )}
                  >
                    {w.text}
                  </button>{" "}
                </span>
              );
            })
          : fallback}
      </p>
    </div>
  );
}
