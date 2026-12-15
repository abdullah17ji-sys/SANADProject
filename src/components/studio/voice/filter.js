/**
 * Pure voice-library filtering (browser-safe). Voices have the shape of mapVoice() in
 * src/lib/elevenlabs/client.js: { voiceId, name, category, description, previewUrl,
 * labels: { accent, gender, age, language, useCase, descriptive }, languages: string[],
 * languagePreviews: { language, accent, previewUrl }[] }.
 */

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // combining marks: Latin accents, Arabic harakat
    .trim();

/** Distinct, sorted filter options present in the library. */
export function voiceFacets(voices) {
  const languages = new Set();
  const genders = new Set();
  const accents = new Set();
  for (const v of voices ?? []) {
    for (const l of v.languages ?? []) if (l) languages.add(l);
    if (v.labels?.gender) genders.add(v.labels.gender);
    if (v.labels?.accent) accents.add(v.labels.accent.toLowerCase());
  }
  const sorted = (set) => [...set].sort((a, b) => a.localeCompare(b));
  return { languages: sorted(languages), genders: sorted(genders), accents: sorted(accents) };
}

/**
 * @param {object[]} voices
 * @param {{ search?: string, language?: string, gender?: string, accent?: string, preferLanguage?: string }} filters
 *   "" / "all" means no filter. preferLanguage floats voices speaking that language to the top.
 */
export function filterVoices(voices, { search = "", language = "", gender = "", accent = "", preferLanguage = "" } = {}) {
  const q = norm(search);
  const on = (v) => v && v !== "all";
  const list = (voices ?? []).filter((v) => {
    if (on(language) && !(v.languages ?? []).includes(language)) return false;
    if (on(gender) && v.labels?.gender !== gender) return false;
    if (on(accent) && (v.labels?.accent ?? "").toLowerCase() !== accent) return false;
    if (q) {
      const hay = norm(
        [v.name, v.description, v.category, ...Object.values(v.labels ?? {}), ...(v.languages ?? [])].join(" "),
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (!preferLanguage) return list;
  const speaks = (v) => ((v.languages ?? []).includes(preferLanguage) ? 0 : 1);
  return list
    .map((v, i) => [v, i])
    .sort((a, b) => speaks(a[0]) - speaks(b[0]) || a[1] - b[1])
    .map(([v]) => v);
}

/** Best sample for a voice: the course-language preview when ElevenLabs verified one. */
export function previewFor(voice, language) {
  const localized = (voice?.languagePreviews ?? []).find((p) => p.language === language && p.previewUrl);
  return localized?.previewUrl || voice?.previewUrl || "";
}
