"use client";

import { useLocale, useTranslations } from "next-intl";
import { Loader2, Mic, Play, RotateCcw, Save, Square, Check, UserRound } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { formatNumber, VOICE_DEFAULTS } from "@/components/studio/voice/format";

const SLIDERS = [
  { key: "stability", min: 0, max: 1, step: 0.05, digits: 2 },
  { key: "similarityBoost", min: 0, max: 1, step: 0.05, digits: 2 },
  { key: "style", min: 0, max: 1, step: 0.05, digits: 2 },
  { key: "speed", min: 0.7, max: 1.2, step: 0.05, digits: 2 },
];

/**
 * Narrator card: the chosen voice, its sliders and model, "Test voice" and "Save".
 * @param {{ draft: object, onChange: (patch: object) => void, models: { id: string }[],
 *   configured: boolean, dirty: boolean, saving: boolean, savedFlash: boolean, onSave: () => void,
 *   testing: boolean, testPlaying: boolean, onTest: () => void, error: string | null }} props
 */
export function VoiceSettingsPanel({
  draft,
  onChange,
  models,
  configured,
  dirty,
  saving,
  savedFlash,
  onSave,
  testing,
  testPlaying,
  onTest,
  error,
}) {
  const t = useTranslations("Studio.voice");
  const locale = useLocale();
  const hasVoice = Boolean(draft.voiceId);

  return (
    <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-paper">
            {hasVoice ? <Mic className="h-5 w-5" aria-hidden="true" /> : <UserRound className="h-5 w-5" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">{t("current.label")}</p>
            <h2 className="truncate font-display text-2xl text-ink">
              {hasVoice ? draft.voiceName || draft.voiceId : t("current.none")}
            </h2>
            {!hasVoice ? <p className="text-sm text-ink-soft">{t("current.pick")}</p> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? (
            <span className="rounded-full bg-warm-50 px-3 py-1 text-xs font-semibold text-warm-800">
              {t("current.unsaved")}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onTest}
            disabled={!configured || !hasVoice || testing}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : testPlaying ? (
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            {testing ? t("settings.testing") : testPlaying ? t("settings.stop") : t("settings.test")}
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={!hasVoice || !dirty || saving}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : savedFlash ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {saving ? t("settings.saving") : savedFlash ? t("settings.saved") : t("settings.save")}
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-[13px] font-semibold text-ink">{t("settings.model")}</legend>
          {models.map((model) => {
            const active = draft.modelId === model.id;
            return (
              <label
                key={model.id}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors",
                  active ? "border-ink bg-paper" : "border-border hover:bg-paper-sunken",
                )}
              >
                <input
                  type="radio"
                  name="voice-model"
                  value={model.id}
                  checked={active}
                  onChange={() => onChange({ modelId: model.id })}
                  className="mt-1 accent-ink"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{t(`models.${model.id}.name`)}</span>
                  <span className="block text-xs leading-relaxed text-ink-muted">{t(`models.${model.id}.hint`)}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-ink">{t("settings.title")}</h3>
            <button
              type="button"
              onClick={() => onChange({ ...VOICE_DEFAULTS })}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              {t("settings.reset")}
            </button>
          </div>
          {SLIDERS.map((s) => {
            const inputId = `voice-${s.key}`;
            return (
              <div key={s.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor={inputId} className="text-sm font-medium text-ink">
                    {t(`settings.${s.key}`)}
                  </label>
                  <output htmlFor={inputId} className="font-mono text-xs text-ink-soft tabular-nums">
                    {s.key === "speed"
                      ? `${formatNumber(draft[s.key], locale, 2)}×`
                      : formatNumber(draft[s.key], locale, 2)}
                  </output>
                </div>
                <input
                  id={inputId}
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={draft[s.key]}
                  onChange={(e) => onChange({ [s.key]: Number(e.target.value) })}
                  className="mt-2 w-full accent-ink"
                />
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">{t(`settings.${s.key}Hint`)}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
