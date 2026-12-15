import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/studio/config", () => ({
  getStudioConfig: () => config,
  hasElevenLabs: () => Boolean(config.ELEVENLABS_API_KEY),
}));

import { alignmentToWords, audioDurationMs } from "@/lib/elevenlabs/alignment";
import {
  ElevenLabsError,
  errorFromResponse,
  listVoices,
  mapVoice,
  textToSpeechStream,
  textToSpeechWithTimestamps,
  ttsBody,
} from "@/lib/elevenlabs/client";
import { ttsModel } from "@/lib/elevenlabs/models";

var config;

beforeEach(() => {
  config = {
    ELEVENLABS_API_KEY: "xi-test",
    ELEVENLABS_BASE_URL: "https://api.elevenlabs.io",
    ELEVENLABS_MODEL_ID: "eleven_multilingual_v2",
    ELEVENLABS_DEFAULT_VOICE_ID: "",
    ELEVENLABS_OUTPUT_FORMAT: "mp3_44100_128",
  };
});
afterEach(() => vi.unstubAllGlobals());

/** Builds an ElevenLabs-style alignment for `text`, each char lasting `step` seconds. */
function align(text, step = 0.1, offset = 0) {
  const characters = [...text];
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => offset + i * step),
    character_end_times_seconds: characters.map((_, i) => offset + (i + 1) * step),
  };
}

describe("alignmentToWords", () => {
  it("groups English characters into timed words", () => {
    const words = alignmentToWords(align("Hi there, you"));
    expect(words).toEqual([
      { text: "Hi", startMs: 0, endMs: 200 },
      { text: "there,", startMs: 300, endMs: 900 },
      { text: "you", startMs: 1000, endMs: 1300 },
    ]);
  });

  it("handles Arabic with diacritics and a non-breaking space", () => {
    const text = "مرحبًا بكم في الدرس";
    const words = alignmentToWords(align(text));
    expect(words.map((w) => w.text)).toEqual(["مرحبًا", "بكم", "في", "الدرس"]);
    expect(words[0]).toMatchObject({ startMs: 0, endMs: 600 });
    expect(words[1].startMs).toBe(700);
  });

  it("glues stand-alone punctuation to a neighbouring word", () => {
    expect(alignmentToWords(align("Wait — what ?")).map((w) => w.text)).toEqual(["Wait —", "what ?"]);
    expect(alignmentToWords(align("« مرحبا »")).map((w) => w.text)).toEqual(["« مرحبا »"]);
  });

  it("is defensive about missing or mismatched arrays", () => {
    expect(alignmentToWords(null)).toEqual([]);
    expect(alignmentToWords({ characters: ["a", "b"], character_start_times_seconds: [0], character_end_times_seconds: [0.1] })).toEqual([
      { text: "a", startMs: 0, endMs: 100 },
    ]);
  });

  it("keeps timings monotonic", () => {
    const a = align("ab cd");
    a.character_start_times_seconds[3] = 0; // out of order from the API
    const words = alignmentToWords(a);
    expect(words[1].startMs).toBeGreaterThanOrEqual(words[0].startMs);
  });
});

describe("audioDurationMs", () => {
  it("takes the latest end time across alignments", () => {
    expect(audioDurationMs(align("abc"), align("abcdef"))).toBe(600);
    expect(audioDurationMs(null, undefined)).toBe(0);
  });
});

describe("errorFromResponse", () => {
  it.each([
    [401, { detail: { status: "invalid_api_key", message: "bad" } }, "unauthorized"],
    [401, { detail: { status: "quota_exceeded", message: "no credits" } }, "quota_exceeded"],
    [402, null, "quota_exceeded"],
    [429, { detail: { status: "too_many_concurrent_requests" } }, "rate_limited"],
    [422, { detail: [{ msg: "field required" }] }, "invalid"],
    [404, { detail: { status: "voice_not_found" } }, "invalid"],
    [500, null, "unavailable"],
    [504, null, "timeout"],
  ])("%i %j -> %s", (status, payload, kind) => {
    const err = errorFromResponse(status, payload);
    expect(err).toBeInstanceOf(ElevenLabsError);
    expect(err.kind).toBe(kind);
  });
});

describe("ttsBody", () => {
  it("maps settings and neighbour text for stitching models", () => {
    const body = ttsBody({
      text: "Hello",
      modelId: "eleven_multilingual_v2",
      voiceSettings: { stability: 0.3, similarityBoost: 0.9, style: 0.1, speed: 1.5 },
      previousText: "Before.",
      nextText: "After.",
      languageCode: "en",
    });
    expect(body).toEqual({
      text: "Hello",
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.3, similarity_boost: 0.9, style: 0.1, use_speaker_boost: true, speed: 1.2 },
      previous_text: "Before.",
      next_text: "After.",
    });
  });

  it("drops stitching for eleven_v3 and sends language_code when supported", () => {
    const body = ttsBody({ text: "x", modelId: "eleven_v3", previousText: "a", nextText: "b", languageCode: "ar" });
    expect(body.previous_text).toBeUndefined();
    expect(body.next_text).toBeUndefined();
    expect(body.language_code).toBe("ar");
  });

  it("eleven_v4: no stitching, language_code sent, stability snapped to a preset, 100k limit", () => {
    const body = ttsBody({
      text: "x",
      modelId: "eleven_v4",
      voiceSettings: { stability: 0.6 },
      previousText: "a",
      nextText: "b",
      languageCode: "ar",
    });
    expect(body.model_id).toBe("eleven_v4");
    expect(body.previous_text).toBeUndefined();
    expect(body.next_text).toBeUndefined();
    expect(body.language_code).toBe("ar");
    expect(body.voice_settings.stability).toBe(0.5);
    expect(ttsModel("eleven_v4").maxChars).toBe(100000);
  });

  it("unknown model ids fall back to the default model's capabilities", () => {
    expect(ttsModel("nope").id).toBe("eleven_multilingual_v2");
  });
});

describe("textToSpeechWithTimestamps", () => {
  const alignment = align("Hi you");

  it("calls the with-timestamps endpoint and decodes the audio", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(
        { audio_base64: Buffer.from("ID3-audio").toString("base64"), alignment, normalized_alignment: alignment },
        { headers: { "request-id": "req-1" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const out = await textToSpeechWithTimestamps({
      voiceId: "voice123",
      text: "Hi you",
      modelId: "eleven_flash_v2_5",
      voiceSettings: { stability: 0.5, similarity_boost: 0.75, style: 0, speed: 1 },
      languageCode: "en",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://api.elevenlabs.io/v1/text-to-speech/voice123/with-timestamps?output_format=mp3_44100_128",
    );
    expect(init.method).toBe("POST");
    expect(init.headers["xi-api-key"]).toBe("xi-test");
    expect(JSON.parse(init.body)).toMatchObject({ text: "Hi you", model_id: "eleven_flash_v2_5", language_code: "en" });
    expect(out.audio.toString()).toBe("ID3-audio");
    expect(out.alignment).toEqual(alignment);
    expect(out.durationMs).toBe(600);
    expect(out.requestId).toBe("req-1");
  });

  it("fails fast with not_configured and never calls the API without a key", async () => {
    config.ELEVENLABS_API_KEY = "";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(textToSpeechWithTimestamps({ voiceId: "v1", text: "Hi" })).rejects.toMatchObject({
      kind: "not_configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid input before calling the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(textToSpeechWithTimestamps({ voiceId: "../x", text: "Hi" })).rejects.toMatchObject({ kind: "invalid" });
    await expect(textToSpeechWithTimestamps({ voiceId: "v1", text: "  " })).rejects.toMatchObject({ kind: "invalid" });
    await expect(
      textToSpeechWithTimestamps({ voiceId: "v1", text: "x".repeat(5001), modelId: "eleven_v3" }),
    ).rejects.toMatchObject({ kind: "invalid" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not retry hard errors (quota)", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ detail: { status: "quota_exceeded", message: "out" } }, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(textToSpeechWithTimestamps({ voiceId: "v1", text: "Hi" })).rejects.toMatchObject({
      kind: "quota_exceeded",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a rate limit then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ detail: { status: "system_busy" } }, { status: 429, headers: { "retry-after": "0.001" } }),
      )
      .mockResolvedValueOnce(Response.json({ audio_base64: Buffer.from("ok").toString("base64"), alignment }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await textToSpeechWithTimestamps({ voiceId: "v1", text: "Hi you" });
    expect(out.audio.toString()).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps an aborted request to a timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      }),
    );
    await expect(textToSpeechWithTimestamps({ voiceId: "v1", text: "Hi" })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("treats a response without audio as unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ alignment })));
    await expect(textToSpeechWithTimestamps({ voiceId: "v1", text: "Hi" })).rejects.toMatchObject({
      kind: "unavailable",
    });
  }, 15_000);
});

describe("textToSpeechStream", () => {
  it("returns the upstream audio body", async () => {
    const fetchMock = vi.fn(async () => new Response("mp3-bytes", { headers: { "content-type": "audio/mpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await textToSpeechStream({ voiceId: "v1", text: "Hi" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/v1/text-to-speech/v1/stream?output_format=mp3_44100_128");
    expect(out.contentType).toBe("audio/mpeg");
    expect(await new Response(out.body).text()).toBe("mp3-bytes");
  });
});

describe("listVoices", () => {
  const apiVoice = (id, extra = {}) => ({
    voice_id: id,
    name: `Voice ${id}`,
    category: "premade",
    labels: { accent: "Saudi", gender: "Male", age: "young", use_case: "narration" },
    preview_url: `https://cdn/${id}.mp3`,
    verified_languages: [{ language: "ar", model_id: "eleven_multilingual_v2", preview_url: `https://cdn/${id}-ar.mp3` }],
    ...extra,
  });

  it("follows pagination and maps voices", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ voices: [apiVoice("a")], has_more: true, next_page_token: "p2" }))
      .mockResolvedValueOnce(Response.json({ voices: [apiVoice("b", { labels: { language: "en" } })], has_more: false }));
    vi.stubGlobal("fetch", fetchMock);

    const voices = await listVoices();
    expect(voices.map((v) => v.voiceId)).toEqual(["a", "b"]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/v2/voices?page_size=100");
    expect(String(fetchMock.mock.calls[1][0])).toContain("next_page_token=p2");
    expect(voices[0]).toMatchObject({
      name: "Voice a",
      previewUrl: "https://cdn/a.mp3",
      languages: ["ar"],
      labels: { accent: "Saudi", gender: "male", useCase: "narration" },
    });
    expect(voices[0].languagePreviews[0]).toMatchObject({ language: "ar", previewUrl: "https://cdn/a-ar.mp3" });
    expect(voices[1].languages).toEqual(["en", "ar"]);
  });

  it("maps voices with missing fields safely", () => {
    expect(mapVoice({ voice_id: "x" })).toMatchObject({ voiceId: "x", name: "", previewUrl: "", languages: [] });
  });

  it("surfaces an invalid key as unauthorized", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: { status: "invalid_api_key" } }, { status: 401 })));
    await expect(listVoices()).rejects.toMatchObject({ kind: "unauthorized" });
  });
});
