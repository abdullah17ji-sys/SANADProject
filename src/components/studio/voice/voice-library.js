"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AudioLines, Check, Library, Pause, Play, RefreshCw, Search, X } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { filterVoices, previewFor, voiceFacets } from "@/components/studio/voice/filter";

const select =
  "h-10 rounded-full border border-border bg-paper px-3.5 text-sm text-ink outline-none transition-colors focus:border-ink/40";

/**
 * Searchable, filterable grid of ElevenLabs voices.
 * @param {{ voices: object[] | null, status: "idle"|"loading"|"ready"|"error"|"unavailable",
 *   error: string | null, onRetry: () => void, selectedId: string, onSelect: (voice: object) => void,
 *   player: { play: Function, playingKey: string | null }, language: string }} props
 */
export function VoiceLibrary({ voices, status, error, onRetry, selectedId, onSelect, player, language }) {
  const t = useTranslations("Studio.voice");
  const [search, setSearch] = useState("");
  const [lang, setLang] = useState("all");
  const [gender, setGender] = useState("all");
  const [accent, setAccent] = useState("all");

  const facets = useMemo(() => voiceFacets(voices ?? []), [voices]);
  const shown = useMemo(
    () => filterVoices(voices ?? [], { search, language: lang, gender, accent, preferLanguage: language }),
    [voices, search, lang, gender, accent, language],
  );
  const filtered = search || lang !== "all" || gender !== "all" || accent !== "all";

  const languageName = (code) => (t.has(`languages.${code}`) ? t(`languages.${code}`) : code.toUpperCase());
  const genderName = (g) => (t.has(`gender.${g}`) ? t(`gender.${g}`) : g);

  return (
    <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-2xl text-ink">
            <Library className="h-5 w-5 text-ink-muted" aria-hidden="true" />
            {t("library.title")}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t("library.subtitle")}</p>
        </div>
        {status === "ready" ? (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span>{t("library.count", { count: shown.length })}</span>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium hover:bg-paper-sunken hover:text-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("library.refresh")}
            </button>
          </div>
        ) : null}
      </div>

      {status === "unavailable" ? (
        <EmptyState icon={AudioLines} text={t("library.unavailable")} />
      ) : status === "loading" || status === "idle" ? (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          <span className="sr-only">{t("library.loading")}</span>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-3xl bg-paper-sunken" />
          ))}
        </div>
      ) : status === "error" ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-3xl border border-dashed border-border px-6 py-10 text-center">
          <p className="text-sm text-ink-soft">{error || t("library.error")}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-sunken"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("library.retry")}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[12rem] flex-1">
              <span className="sr-only">{t("library.search")}</span>
              <Search
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("library.search")}
                className="h-10 w-full rounded-full border border-border bg-paper ps-10 pe-4 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-ink/40"
              />
            </label>
            <select aria-label={t("library.language")} value={lang} onChange={(e) => setLang(e.target.value)} className={select}>
              <option value="all">{t("library.allLanguages")}</option>
              {facets.languages.map((l) => (
                <option key={l} value={l}>
                  {languageName(l)}
                </option>
              ))}
            </select>
            <select aria-label={t("library.gender")} value={gender} onChange={(e) => setGender(e.target.value)} className={select}>
              <option value="all">{t("library.allGenders")}</option>
              {facets.genders.map((g) => (
                <option key={g} value={g}>
                  {genderName(g)}
                </option>
              ))}
            </select>
            <select aria-label={t("library.accent")} value={accent} onChange={(e) => setAccent(e.target.value)} className={select}>
              <option value="all">{t("library.allAccents")}</option>
              {facets.accents.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            {filtered ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setLang("all");
                  setGender("all");
                  setAccent("all");
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-muted hover:bg-paper-sunken hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {t("library.clear")}
              </button>
            ) : null}
          </div>

          {shown.length === 0 ? (
            <EmptyState icon={Search} text={t("library.empty")} />
          ) : (
            <ul className="mt-5 grid max-h-[36rem] gap-3 overflow-y-auto pe-1 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((voice) => {
                const selected = voice.voiceId === selectedId;
                const sample = previewFor(voice, language);
                const key = `voice:${voice.voiceId}`;
                const playing = player.playingKey === key;
                const tags = [
                  voice.labels.gender && genderName(voice.labels.gender),
                  voice.labels.accent,
                  voice.labels.age,
                  voice.labels.useCase,
                ].filter(Boolean);
                return (
                  <li
                    key={voice.voiceId}
                    className={cx(
                      "flex flex-col gap-3 rounded-3xl border p-4 transition-colors",
                      selected ? "border-ink bg-paper" : "border-border bg-paper-raised hover:border-border-strong",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => player.play(key, sample)}
                        disabled={!sample}
                        aria-label={playing ? t("library.pause") : t("library.play")}
                        title={sample ? undefined : t("library.noPreview")}
                        className={cx(
                          "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                          playing ? "bg-ink text-paper" : "bg-paper-sunken text-ink hover:bg-ink hover:text-paper",
                        )}
                      >
                        {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink" dir="auto">
                          {voice.name}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {voice.languages.length
                            ? voice.languages.slice(0, 4).map(languageName).join(" · ")
                            : voice.category}
                        </p>
                      </div>
                    </div>
                    {voice.description || voice.labels.descriptive ? (
                      <p className="line-clamp-2 text-xs leading-relaxed text-ink-soft" dir="auto">
                        {voice.description || voice.labels.descriptive}
                      </p>
                    ) : null}
                    {tags.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {tags.map((tag) => (
                          <span key={tag} className="rounded-full bg-paper-sunken px-2.5 py-0.5 text-[11px] font-medium text-ink-soft">
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onSelect(voice)}
                      disabled={selected}
                      className={cx(
                        "mt-auto inline-flex h-9 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors",
                        selected ? "bg-ink text-paper" : "border border-border text-ink hover:bg-paper-sunken",
                      )}
                    >
                      {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                      {selected ? t("library.selected") : t("library.select")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function EmptyState({ icon: Icon, text }) {
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-3xl border border-dashed border-border px-6 py-10 text-center">
      <Icon className="h-6 w-6 text-ink-faint" aria-hidden="true" />
      <p className="max-w-md text-sm text-ink-soft">{text}</p>
    </div>
  );
}
