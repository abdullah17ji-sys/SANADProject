import { getStudioConfig } from "@/lib/studio/config";
import { alignmentToWords, audioDurationMs } from "@/lib/elevenlabs/alignment";
import { DEFAULT_TTS_MODEL, ttsModel } from "@/lib/elevenlabs/models";

/**
 * ElevenLabs REST client (server-only, plain fetch, no SDK). Endpoints verified against
 * https://elevenlabs.io/docs/api-reference (2026-11):
 *
 *   GET  /v2/voices?page_size<=100&next_page_token&search
 *        -> { voices: [{ voice_id, name, category, labels, preview_url, description,
 *             verified_languages: [{ language, model_id, accent, locale, preview_url }] }],
 *             has_more, next_page_token }
 *   POST /v1/text-to-speech/{voice_id}/with-timestamps?output_format=mp3_44100_128
 *        { text, model_id, language_code?, voice_settings{stability, similarity_boost, style,
 *          use_speaker_boost, speed}, previous_text?, next_text? }
 *        -> { audio_base64, alignment, normalized_alignment }  (alignment = per character
 *             characters / character_start_times_seconds / character_end_times_seconds)
 *   POST /v1/text-to-speech/{voice_id}/stream  same body -> audio bytes (chunked)
 *
 * Auth: "xi-api-key" header. Errors come back as { detail: { status, message } } (or a 422
 * { detail: [...] } validation list) and are mapped to ElevenLabsError kinds below.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "lib/elevenlabs/client.js was imported in the browser — never do this.",
  );
}

export { alignmentToWords, audioDurationMs };

export const ELEVENLABS_ERROR_KINDS = [
  "not_configured",
  "unauthorized",
  "quota_exceeded",
  "rate_limited",
  "invalid",
  "unavailable",
  "timeout",
];

export class ElevenLabsError extends Error {
  /**
   * @param {"not_configured"|"unauthorized"|"quota_exceeded"|"rate_limited"|"invalid"|"unavailable"|"timeout"} kind
   * @param {string} message
   * @param {{ status?: number, code?: string, retryAfterMs?: number }} [extra]
   */
  constructor(kind, message, extra = {}) {
    super(message);
    this.name = "ElevenLabsError";
    this.kind = kind;
    this.status = extra.status ?? null;
    this.code = extra.code ?? null;
    this.retryAfterMs = extra.retryAfterMs ?? null;
  }
}

const TTS_TIMEOUT_MS = 90_000;
const LIST_TIMEOUT_MS = 15_000;
const STREAM_TIMEOUT_MS = 30_000;

function credentials() {
  const config = getStudioConfig();
  if (!config.ELEVENLABS_API_KEY) {
    throw new ElevenLabsError(
      "not_configured",
      "ELEVENLABS_API_KEY is not set",
    );
  }
  return {
    key: config.ELEVENLABS_API_KEY,
    baseUrl: config.ELEVENLABS_BASE_URL.replace(/\/+$/, ""),
  };
}

function retryAfter(res) {
  const raw = res.headers?.get?.("retry-after");
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, 30_000)
    : null;
}

/** Maps an HTTP error response (status + parsed body) to an ElevenLabsError. Exported for tests. */
export function errorFromResponse(status, payload, retryAfterMs = null) {
  const detail = payload?.detail;
  const code =
    typeof detail?.status === "string"
      ? detail.status
      : typeof detail?.code === "string"
        ? detail.code
        : "";
  const message =
    (typeof detail?.message === "string" && detail.message) ||
    (Array.isArray(detail) &&
      detail
        .map((d) => d?.msg)
        .filter(Boolean)
        .join("; ")) ||
    `ElevenLabs responded ${status}`;
  const extra = {
    status,
    code: code || undefined,
    retryAfterMs: retryAfterMs ?? undefined,
  };

  if (/quota|credits|payment/i.test(code) || status === 402) {
    return new ElevenLabsError("quota_exceeded", message, extra);
  }
  if (status === 401 || status === 403)
    return new ElevenLabsError("unauthorized", message, extra);
  if (status === 429)
    return new ElevenLabsError("rate_limited", message, extra);
  if (status === 408 || status === 504)
    return new ElevenLabsError("timeout", message, extra);
  if (status >= 400 && status < 500)
    return new ElevenLabsError("invalid", message, extra);
  return new ElevenLabsError("unavailable", message, extra);
}

/**
 * One HTTP call with a timeout. Returns the raw Response on 2xx; throws ElevenLabsError otherwise.
 * The timeout covers the time until the response headers AND (when readBody) the body.
 */
async function call(
  path,
  {
    method = "GET",
    query,
    body,
    timeoutMs,
    accept = "application/json",
    signal,
  } = {},
) {
  const { key, baseUrl } = credentials();
  const url = new URL(baseUrl + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "")
      url.searchParams.set(k, String(v));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener?.("abort", onAbort, { once: true });

  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        "xi-api-key": key,
        Accept: accept,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onAbort);
    if (err?.name === "AbortError")
      throw new ElevenLabsError("timeout", "ElevenLabs request timed out");
    throw new ElevenLabsError("unavailable", "ElevenLabs is unreachable");
  }

  if (!res.ok) {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onAbort);
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    throw errorFromResponse(res.status, payload, retryAfter(res));
  }

  return {
    res,
    /** Stops the timeout; keepSignal leaves the caller's abort signal wired (for streams). */
    done({ keepSignal = false } = {}) {
      clearTimeout(timer);
      if (!keepSignal) signal?.removeEventListener?.("abort", onAbort);
    },
  };
}

async function readJson(path, options) {
  const { res, done } = await call(path, options);
  try {
    return await res.json();
  } catch (err) {
    if (err?.name === "AbortError")
      throw new ElevenLabsError("timeout", "ElevenLabs request timed out");
    throw new ElevenLabsError(
      "unavailable",
      "ElevenLabs returned an unreadable response",
    );
  } finally {
    done();
  }
}

const sleep = (msec) => new Promise((resolve) => setTimeout(resolve, msec));

/**
 * ElevenLabs caps parallel requests per subscription (3 on the starter plans). Several lessons
 * narrate at the same time during "Generate full course", so every synthesis call in this process
 * goes through one shared queue. ELEVENLABS_MAX_CONCURRENCY overrides the default (2, leaving a
 * slot for voice previews). Kept on globalThis so dev reloads share the same queue.
 */
function synthesisSlots() {
  const key = Symbol.for("sanad.elevenlabs.slots");
  if (!globalThis[key]) {
    const n = Number.parseInt(process.env.ELEVENLABS_MAX_CONCURRENCY ?? "", 10);
    globalThis[key] = {
      limit: Number.isInteger(n) && n >= 1 && n <= 20 ? n : 2,
      active: 0,
      waiting: [],
    };
  }
  return globalThis[key];
}

async function withSlot(fn) {
  const slots = synthesisSlots();
  if (slots.active >= slots.limit)
    await new Promise((resolve) => slots.waiting.push(resolve));
  slots.active++;
  try {
    return await fn();
  } finally {
    slots.active--;
    slots.waiting.shift()?.();
  }
}

/**
 * Retries transient failures with backoff. Rate limits get more attempts (another app or a
 * preview may hold a slot); other failures keep the short budget.
 */
async function withRetry(
  fn,
  { retries = 2, rateLimitRetries = 6, baseDelayMs = 1500 } = {},
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const limited =
        err instanceof ElevenLabsError && err.kind === "rate_limited";
      const transient =
        limited ||
        (err instanceof ElevenLabsError && err.kind === "unavailable");
      if (!transient || attempt >= (limited ? rateLimitRetries : retries))
        throw err;
      const backoff =
        Math.min(baseDelayMs * 2 ** attempt, 20_000) +
        Math.floor(Math.random() * 500);
      await sleep(err.retryAfterMs ?? backoff);
    }
  }
}

// --- Voices ---------------------------------------------------------------------------------

const label = (labels, ...keys) => {
  for (const k of keys) {
    const v = labels?.[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

/** API voice -> the camelCase shape the UI uses. Exported for tests. */
export function mapVoice(v) {
  const labels = v?.labels && typeof v.labels === "object" ? v.labels : {};
  const verified = Array.isArray(v?.verified_languages)
    ? v.verified_languages
    : [];
  const languages = [
    ...new Set(
      [label(labels, "language"), ...verified.map((l) => l?.language)]
        .filter((l) => typeof l === "string" && l)
        .map((l) => l.toLowerCase().slice(0, 2)),
    ),
  ];
  return {
    voiceId: String(v?.voice_id ?? ""),
    name: String(v?.name ?? ""),
    category: String(v?.category ?? ""),
    description: typeof v?.description === "string" ? v.description : "",
    previewUrl: typeof v?.preview_url === "string" ? v.preview_url : "",
    labels: {
      accent: label(labels, "accent"),
      gender: label(labels, "gender").toLowerCase(),
      age: label(labels, "age"),
      language: label(labels, "language"),
      useCase: label(labels, "use_case", "use case", "usecase"),
      descriptive: label(labels, "descriptive", "description"),
    },
    languages,
    /** Per-language samples (e.g. an Arabic preview of a multilingual voice). */
    languagePreviews: verified
      .filter((l) => typeof l?.preview_url === "string" && l.preview_url)
      .map((l) => ({
        language: String(l.language ?? "")
          .toLowerCase()
          .slice(0, 2),
        accent: typeof l.accent === "string" ? l.accent : "",
        previewUrl: l.preview_url,
      })),
  };
}

/**
 * Every voice the account can use (premade + its own library), following pagination.
 * @param {{ search?: string, pageSize?: number, maxPages?: number, signal?: AbortSignal }} [options]
 */
export async function listVoices({
  search = "",
  pageSize = 100,
  maxPages = 5,
  signal,
} = {}) {
  const voices = [];
  let token = null;
  for (let page = 0; page < maxPages; page++) {
    const payload = await withRetry(
      () =>
        readJson("/v2/voices", {
          query: {
            page_size: Math.min(Math.max(pageSize, 1), 100),
            search: search || undefined,
            next_page_token: token || undefined,
            include_total_count: "false",
          },
          timeoutMs: LIST_TIMEOUT_MS,
          signal,
        }),
      { retries: 1 },
    );
    for (const v of Array.isArray(payload?.voices) ? payload.voices : []) {
      const mapped = mapVoice(v);
      if (mapped.voiceId) voices.push(mapped);
    }
    token = payload?.next_page_token ?? null;
    if (!payload?.has_more || !token) break;
  }
  return voices;
}

// --- Text to speech -------------------------------------------------------------------------

const clamp = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/**
 * eleven_v3 only accepts three stability presets: 0 (Creative), 0.5 (Natural), 1 (Robust).
 * Map a free 0..1 slider value to the nearest preset. eleven_v4 and eleven_v4_turbo get the same mapping because
 * the three presets are valid on any model and v4's own rules are not documented.
 */
const v3Stability = (v) => (v < 0.25 ? 0 : v > 0.75 ? 1 : 0.5);
const PRESET_STABILITY_MODELS = new Set(["eleven_v3", "eleven_v4", "eleven_v4_turbo"]);

const MAX_SEED = 4294967295;

/**
 * Builds the JSON body shared by the TTS endpoints. Exported for tests.
 *
 * Per model (see models.js): previous_text/next_text only for models that support request
 * stitching (never eleven_v3 / eleven_v4); language_code only where honoured (not eleven_multilingual_v2).
 * apply_text_normalization is left to the API default ("auto"): forcing "on" is Enterprise-only
 * on the flash models. An optional integer `seed` makes re-generations of the same text sound
 * consistent (best-effort determinism).
 */
export function ttsBody({
  text,
  modelId,
  voiceSettings = {},
  previousText,
  nextText,
  languageCode,
  seed,
}) {
  const id = modelId || DEFAULT_TTS_MODEL;
  const model = ttsModel(id);
  const vs = voiceSettings ?? {};
  const stability = clamp(vs.stability, 0, 1, 0.5);
  const body = {
    text,
    model_id: id,
    voice_settings: {
      stability: PRESET_STABILITY_MODELS.has(id) ? v3Stability(stability) : stability,
      similarity_boost: clamp(
        vs.similarity_boost ?? vs.similarityBoost,
        0,
        1,
        0.75,
      ),
      style: clamp(vs.style, 0, 1, 0),
      use_speaker_boost: vs.use_speaker_boost ?? vs.useSpeakerBoost ?? true,
      speed: clamp(vs.speed, 0.7, 1.2, 1),
    },
  };
  if (model.stitching) {
    if (previousText) body.previous_text = previousText;
    if (nextText) body.next_text = nextText;
  }
  if (model.languageCode && languageCode) body.language_code = languageCode;
  if (Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED) body.seed = seed;
  return body;
}

function assertTtsInput({ voiceId, text, modelId }) {
  if (typeof voiceId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(voiceId)) {
    throw new ElevenLabsError("invalid", "A valid voice id is required");
  }
  if (typeof text !== "string" || !text.trim())
    throw new ElevenLabsError("invalid", "Text is empty");
  if (text.length > ttsModel(modelId).maxChars) {
    throw new ElevenLabsError(
      "invalid",
      "Text is longer than the model allows",
    );
  }
}

/**
 * Synthesizes `text` and returns the audio plus character timings.
 * @param {{ voiceId: string, text: string, modelId?: string,
 *   voiceSettings?: { stability?: number, similarity_boost?: number, similarityBoost?: number, style?: number, speed?: number },
 *   previousText?: string, nextText?: string, outputFormat?: string, languageCode?: string,
 *   seed?: number, timeoutMs?: number, signal?: AbortSignal }} input
 * @returns {Promise<{ audio: Buffer, alignment: object | null, normalizedAlignment: object | null, durationMs: number, requestId: string | null }>}
 */
export async function textToSpeechWithTimestamps(input) {
  assertTtsInput(input);
  const outputFormat =
    input.outputFormat ||
    getStudioConfig().ELEVENLABS_OUTPUT_FORMAT ||
    "mp3_44100_128";
  const body = ttsBody(input);

  return withRetry(() =>
    withSlot(async () => {
      const { res, done } = await call(
        `/v1/text-to-speech/${encodeURIComponent(input.voiceId)}/with-timestamps`,
        {
          method: "POST",
          query: { output_format: outputFormat },
          body,
          timeoutMs: input.timeoutMs ?? TTS_TIMEOUT_MS,
          signal: input.signal,
        },
      );
      let payload;
      try {
        payload = await res.json();
      } catch (err) {
        if (err?.name === "AbortError")
          throw new ElevenLabsError("timeout", "ElevenLabs request timed out");
        throw new ElevenLabsError(
          "unavailable",
          "ElevenLabs returned an unreadable response",
        );
      } finally {
        done();
      }
      if (typeof payload?.audio_base64 !== "string" || !payload.audio_base64) {
        throw new ElevenLabsError(
          "unavailable",
          "ElevenLabs returned no audio",
        );
      }
      const audio = Buffer.from(payload.audio_base64, "base64");
      if (!audio.length)
        throw new ElevenLabsError(
          "unavailable",
          "ElevenLabs returned no audio",
        );
      const alignment = payload.alignment ?? null;
      const normalizedAlignment = payload.normalized_alignment ?? null;
      return {
        audio,
        alignment,
        normalizedAlignment,
        durationMs: audioDurationMs(alignment, normalizedAlignment),
        requestId: res.headers?.get?.("request-id") ?? null,
      };
    }),
  );
}

/**
 * Streams synthesized audio (for previews; nothing is stored). Returns the upstream body and
 * its content type. The timeout only covers the wait for the first byte.
 * @returns {Promise<{ body: ReadableStream<Uint8Array>, contentType: string }>}
 */
export async function textToSpeechStream(input) {
  assertTtsInput(input);
  const outputFormat = input.outputFormat || "mp3_44100_128";
  const { res, done } = await call(
    `/v1/text-to-speech/${encodeURIComponent(input.voiceId)}/stream`,
    {
      method: "POST",
      query: { output_format: outputFormat },
      body: ttsBody(input),
      timeoutMs: input.timeoutMs ?? STREAM_TIMEOUT_MS,
      accept: "audio/mpeg",
      signal: input.signal,
    },
  );
  // Headers are in: stop the first-byte timer (the stream itself may take longer) but keep the
  // caller's signal wired so a disconnected browser cancels the upstream request.
  done({ keepSignal: true });
  if (!res.body)
    throw new ElevenLabsError("unavailable", "ElevenLabs returned no audio");
  return {
    body: res.body,
    contentType: res.headers?.get?.("content-type") || "audio/mpeg",
  };
}
