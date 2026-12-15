/**
 * ElevenLabs text-to-speech models offered in AI Studio. Pure data, safe in the browser.
 *
 * Verified against https://elevenlabs.io/docs/overview/models (2026-11): all three support
 * Arabic and English and the /v1/text-to-speech/{voice_id}/with-timestamps endpoint.
 * eleven_v4 (added 2026-12) is from the docs only: 100,000-char limit, 90+ languages, and
 * `language_code` accepted. Whether it honours previous_text/next_text is not documented, so
 * stitching is left off (omitting them is always safe). Untested against the live API.
 *
 *   maxChars       per-request character limit
 *   stitching      honours previous_text / next_text (not supported by eleven_v3)
 *   languageCode   honours language_code (eleven_multilingual_v2 ignores it)
 *   audioTags      understands [bracketed] delivery tags (v3/v4); others would read them aloud
 */
export const TTS_MODELS = [
  {
    id: "eleven_multilingual_v2",
    maxChars: 10000,
    stitching: true,
    languageCode: false,
    audioTags: false,
  },
  {
    id: "eleven_flash_v2_5",
    maxChars: 40000,
    stitching: true,
    languageCode: true,
    audioTags: false,
  },
  {
    id: "eleven_v3",
    maxChars: 5000,
    stitching: false,
    languageCode: true,
    audioTags: true,
  },
  {
    id: "eleven_v4",
    maxChars: 100000,
    stitching: false,
    languageCode: true,
    audioTags: true,
  },
  {
    // Real-time sibling of v4 (~100 ms, 90+ languages, audio tags). The docs only describe it
    // for the real-time dialogue websocket; its REST limits are not published, so this uses a
    // conservative 5000 (narration per scene is capped at 2500 anyway). Untested on REST.
    id: "eleven_v4_turbo",
    maxChars: 5000,
    stitching: false,
    languageCode: true,
    audioTags: true,
  },
];

export const DEFAULT_TTS_MODEL = "eleven_multilingual_v2";

export const TTS_MODEL_IDS = TTS_MODELS.map((m) => m.id);

/** Capabilities of a model id; unknown ids get the conservative default model's profile. */
export function ttsModel(modelId) {
  return TTS_MODELS.find((m) => m.id === modelId) ?? TTS_MODELS[0];
}
