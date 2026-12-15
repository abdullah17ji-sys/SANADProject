"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Clock, ListChecks, Loader2, Mic, Wand2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { loadVoicesAction, saveVoiceAction } from "@/app/dashboard/studio/[projectId]/voice/actions";
import { VoiceSettingsPanel } from "@/components/studio/voice/voice-settings-panel";
import { VoiceLibrary } from "@/components/studio/voice/voice-library";
import { LessonNarration } from "@/components/studio/voice/lesson-narration";
import { usePreviewPlayer } from "@/components/studio/voice/use-preview-player";
import { formatDuration } from "@/components/studio/voice/format";

const VOICE_FIELDS = ["voiceId", "voiceName", "modelId", "stability", "similarityBoost", "style", "speed"];
const pick = (v) => Object.fromEntries(VOICE_FIELDS.map((k) => [k, v?.[k]]));
const same = (a, b) => VOICE_FIELDS.every((k) => a[k] === b[k]);

/**
 * AI Studio "Voice" tab: narrator + settings, ElevenLabs voice library, narration per lesson.
 * @param {{ projectId: string, configured: boolean, language: "ar"|"en", voice: object,
 *   lessons: object[], models: { id: string }[] }} props
 */
export function VoiceView({ projectId, configured, language, voice, lessons, models }) {
  const t = useTranslations("Studio.voice");
  const tShell = useTranslations("Studio.shell");
  const locale = useLocale();
  const router = useRouter();
  const player = usePreviewPlayer();

  const [saved, setSaved] = useState(() => pick(voice));
  const [draft, setDraft] = useState(() => pick(voice));
  const dirty = !same(saved, draft);

  const [library, setLibrary] = useState({ status: configured ? "idle" : "unavailable", voices: null, error: null });
  const [saving, startSaving] = useTransition();
  const [savedFlash, setSavedFlash] = useState(false);
  const [testing, setTesting] = useState(false);
  const [panelError, setPanelError] = useState(null);
  const [banner, setBanner] = useState(null);
  const [batch, setBatch] = useState(null); // { done, total } while "narrate all" runs

  const errorText = useCallback(
    (code) => (code && t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.unknown")),
    [t],
  );

  const fetchVoices = useCallback(
    async (refresh = false) => {
      if (!configured) return;
      setLibrary((l) => ({ ...l, status: "loading", error: null }));
      const res = await loadVoicesAction({ refresh });
      if (res.ok) setLibrary({ status: "ready", voices: res.voices, error: null });
      else setLibrary({ status: "error", voices: null, error: errorText(res.detail || res.reason) });
    },
    [configured, errorText],
  );

  useEffect(() => {
    // Initial load of the remote library (an external system), once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchVoices(false);
  }, [fetchVoices]);

  useEffect(() => {
    if (!savedFlash) return undefined;
    const id = setTimeout(() => setSavedFlash(false), 2000);
    return () => clearTimeout(id);
  }, [savedFlash]);

  const onSelect = (v) => {
    setDraft((d) => ({ ...d, voiceId: v.voiceId, voiceName: v.name.slice(0, 120) }));
    setPanelError(null);
  };

  const onSave = () => {
    setPanelError(null);
    startSaving(async () => {
      const res = await saveVoiceAction(projectId, draft);
      if (res.ok) {
        const next = pick(res.voice);
        setSaved(next);
        setDraft(next);
        setSavedFlash(true);
        router.refresh();
      } else {
        setPanelError(errorText(res.reason));
      }
    });
  };

  const onTest = async () => {
    if (player.playingKey === "test") {
      player.stop();
      return;
    }
    setPanelError(null);
    setTesting(true);
    try {
      const res = await fetch("/api/studio/voice/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          voiceId: draft.voiceId,
          modelId: draft.modelId,
          stability: draft.stability,
          similarityBoost: draft.similarityBoost,
          style: draft.style,
          speed: draft.speed,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setPanelError(errorText(body?.code));
        return;
      }
      const blob = await res.blob();
      await player.play("test", URL.createObjectURL(blob), { objectUrl: true });
    } catch {
      setPanelError(errorText("unavailable"));
    } finally {
      setTesting(false);
    }
  };

  // "Narrate all lessons": run each lesson row's generator one after another.
  const runners = useRef(new Map());
  const registerRunner = useCallback((id, fn) => {
    runners.current.set(id, fn);
    return () => runners.current.delete(id);
  }, []);

  const pendingLessons = useMemo(
    () =>
      lessons.filter(
        (l) => l.hasStoryboard && (l.summary.ready < l.summary.total || l.summary.outdated > 0),
      ),
    [lessons],
  );

  const narrateAll = async () => {
    setBanner(null);
    const queue = pendingLessons.map((l) => l.id);
    setBatch({ done: 0, total: queue.length });
    for (let i = 0; i < queue.length; i++) {
      const runner = runners.current.get(queue[i]);
      const res = runner ? await runner() : null;
      setBatch({ done: i + 1, total: queue.length });
      // Configuration / quota problems will fail every lesson: stop early.
      if (res && !res.ok && ["not_configured", "unavailable", "invalid"].includes(res.reason)) break;
    }
    setBatch(null);
    router.refresh();
  };

  const savedVoiceId = saved.voiceId;
  const blockedReason = !configured
    ? tShell("voiceNotConfigured")
    : !savedVoiceId
      ? t("lessons.selectVoiceFirst")
      : null;

  const totals = useMemo(() => {
    let scenes = 0;
    let ready = 0;
    let ms = 0;
    for (const l of lessons) {
      scenes += l.summary.total;
      ready += l.summary.ready - l.summary.outdated;
      ms += l.summary.durationMs;
    }
    return { scenes, ready, ms };
  }, [lessons]);

  const onLessonError = useCallback((code) => setBanner(errorText(code)), [errorText]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="flex items-center gap-2 font-display text-3xl text-ink">
            <Mic className="h-6 w-6 text-ink-muted" aria-hidden="true" />
            {t("title")}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{t("subtitle")}</p>
        </div>
      </div>

      {!configured ? (
        <div role="status" className="flex items-start gap-3 rounded-[2rem] border border-warm-200 bg-warm-50 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warm-800" aria-hidden="true" />
          <div>
            <p className="font-semibold text-warm-900">{tShell("voiceNotConfigured")}</p>
            <p className="mt-1 text-sm text-warm-800">{t("notConfiguredHint")}</p>
          </div>
        </div>
      ) : null}

      {banner ? (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label={t("dismiss")} className="shrink-0 rounded-full p-0.5 hover:bg-danger/10">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <VoiceSettingsPanel
        draft={draft}
        onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
        models={models}
        configured={configured}
        dirty={dirty}
        saving={saving}
        savedFlash={savedFlash}
        onSave={onSave}
        testing={testing}
        testPlaying={player.playingKey === "test"}
        onTest={onTest}
        error={panelError}
      />

      <VoiceLibrary
        voices={library.voices}
        status={library.status}
        error={library.error}
        onRetry={() => fetchVoices(true)}
        selectedId={draft.voiceId}
        onSelect={onSelect}
        player={player}
        language={language}
      />

      <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-2xl text-ink">
              <ListChecks className="h-5 w-5 text-ink-muted" aria-hidden="true" />
              {t("lessons.title")}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">{t("lessons.subtitle")}</p>
            {totals.scenes ? (
              <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span>{t("lessons.totalScenes", { ready: totals.ready, total: totals.scenes })}</span>
                {totals.ms ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDuration(totals.ms, locale)}
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          {pendingLessons.length ? (
            <button
              type="button"
              onClick={narrateAll}
              disabled={Boolean(blockedReason) || Boolean(batch)}
              title={blockedReason || undefined}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {batch ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
              {batch ? t("lessons.batchProgress", { done: batch.done, total: batch.total }) : t("lessons.narrateAll")}
            </button>
          ) : null}
        </div>

        {configured && savedVoiceId && dirty ? (
          <p className="mt-4 rounded-2xl bg-warm-50 px-4 py-2.5 text-xs text-warm-800">{t("lessons.unsavedHint")}</p>
        ) : null}
        {configured && !savedVoiceId ? (
          <p className="mt-4 rounded-2xl bg-paper-sunken px-4 py-2.5 text-xs text-ink-soft">{t("lessons.selectVoiceFirst")}</p>
        ) : null}

        {lessons.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm text-ink-soft">
            {t("lessons.empty")}
          </div>
        ) : (
          <ul className="mt-5 space-y-3">
            {lessons.map((lesson, i) => (
              <LessonNarration
                key={lesson.id}
                projectId={projectId}
                lesson={lesson}
                index={i}
                language={language}
                canGenerate={!blockedReason}
                blockedReason={blockedReason}
                onError={onLessonError}
                registerRunner={registerRunner}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
