/**
 * ElevenLabs text-to-speech models offered in AI Studio. Pure data, safe in the browser.
 *
 * Verified against https://elevenlabs.io/docs/overview/models (2026-11): all three support
 * Arabic and English and the /v1/text-to-speech/{voice_id}/with-timestamps endpoint.
 *
 *   maxChars       per-request character limit
 *   stitching      honours previous_text / next_text (not supported by eleven_v3)
 *   languageCode   honours language_code (eleven_multilingual_v2 ignores it)
 */
export const TTS_MODELS = [
  {
    id: "eleven_multilingual_v2",
    maxChars: 10000,
    stitching: true,
    languageCode: false,
  },
  {
    id: "eleven_flash_v2_5",
    maxChars: 40000,
    stitching: true,
    languageCode: true,
  },
  {
    id: "eleven_v3",
    maxChars: 5000,
    stitching: false,
    languageCode: true,
  },
];

export const DEFAULT_TTS_MODEL = "eleven_multilingual_v2";

export const TTS_MODEL_IDS = TTS_MODELS.map((m) => m.id);

/** Capabilities of a model id; unknown ids get the conservative default model's profile. */
export function ttsModel(modelId) {
  return TTS_MODELS.find((m) => m.id === modelId) ?? TTS_MODELS[0];
}
