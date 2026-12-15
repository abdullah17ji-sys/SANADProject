import { z } from "zod";
import { getStudioConfig, hasElevenLabs } from "@/lib/studio/config";
import {
  NarrationAlignmentSchema,
  StoryboardSchema,
  VoiceSettingsSchema,
  readSettings,
} from "@/lib/studio/schemas";
import {
  STUDIO_BUCKET,
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  studioSession,
  updateStudioProject,
} from "@/repositories/studio-repository";
import {
  ElevenLabsError,
  alignmentToWords,
  listVoices,
  textToSpeechStream,
  textToSpeechWithTimestamps,
} from "@/lib/elevenlabs/client";
import { DEFAULT_TTS_MODEL, TTS_MODEL_IDS, ttsModel } from "@/lib/elevenlabs/models";
import {
  mapWithConcurrency,
  narrationPath,
  neighbourText,
  planNarration,
  spokenNarration,
  summarizeNarration,
} from "@/lib/studio/voice/plan";
import {
  deleteNarrationRows,
  insertNarrationRows,
  mapNarration,
  markNarrationRows,
  selectLessonNarration,
  selectProjectNarration,
  updateNarrationRow,
} from "@/lib/studio/voice/media";

/**
 * AI Studio voice & narration (ElevenLabs). Plain async server functions that run under the
 * CALLER'S Supabase session (Server Actions / Route Handlers). Each returns
 * { ok: true, ... } or { ok: false, reason, detail? } — reason is one of the studio reasons,
 * detail (optional) a finer code for the UI ("no_voice", "no_storyboard", "quota_exceeded" ...).
 */

const idSchema = z.string().uuid();
const NARRATION_CONCURRENCY = 3;
const SIGNED_URL_TTL_S = 60 * 60;
const MIME = "audio/mpeg";

// --- helpers --------------------------------------------------------------------------------

/** ElevenLabsError kind -> studio reason. */
export function reasonFor(err) {
  if (!(err instanceof ElevenLabsError)) return "unknown";
  switch (err.kind) {
    case "not_configured":
    case "unauthorized":
      return "not_configured";
    case "invalid":
      return "invalid";
    case "timeout":
      return "timeout";
    case "quota_exceeded":
    case "rate_limited":
    case "unavailable":
      return "unavailable";
    default:
      return "unknown";
  }
}

const fail = (reason, detail) => (detail ? { ok: false, reason, detail } : { ok: false, reason });
const failFrom = (err) => fail(reasonFor(err), err instanceof ElevenLabsError ? err.kind : undefined);

/** Errors that will fail every following request too: stop the batch early. */
const isFatal = (err) =>
  err instanceof ElevenLabsError && ["not_configured", "unauthorized", "quota_exceeded"].includes(err.kind);

const errorText = (err) =>
  String(err instanceof ElevenLabsError ? `${err.kind}: ${err.message}` : err?.message || "unknown error").slice(0, 500);

/** The TTS model for every narration: ELEVENLABS_MODEL_ID, else the default. */
export function serverModelId() {
  const id = getStudioConfig().ELEVENLABS_MODEL_ID;
  return TTS_MODEL_IDS.includes(id) ? id : DEFAULT_TTS_MODEL;
}

/**
 * The project's voice with the server default voice/model filled in. English courses use
 * ELEVENLABS_DEFAULT_VOICE_ID_EN when set (the main default is usually an Arabic voice).
 */
export function resolveVoice(settings, language = "ar") {
  const voice = readSettings(settings).voice;
  const config = getStudioConfig();
  const fallback =
    (language === "en" && config.ELEVENLABS_DEFAULT_VOICE_ID_EN) || config.ELEVENLABS_DEFAULT_VOICE_ID || "";
  return {
    ...voice,
    voiceId: voice.voiceId || fallback,
    // The model is a server decision (ELEVENLABS_MODEL_ID), never an instructor's pick.
    modelId: serverModelId(),
  };
}

function outputFormat() {
  // Stored files are always .mp3 (see narrationPath); ignore a non-mp3 override.
  const format = getStudioConfig().ELEVENLABS_OUTPUT_FORMAT;
  return /^mp3_/.test(format) ? format : "mp3_44100_128";
}

async function loadLessonContext(lessonId) {
  if (!idSchema.safeParse(lessonId).success) return fail("invalid");
  const s = await studioSession();
  if (!s) return fail("unauthenticated");
  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return fail("not_found");
  const project = await getStudioProject(lesson.projectId);
  if (!project) return fail("not_found");
  return { ok: true, session: s, lesson, project };
}

function storyboardScenes(lesson) {
  const parsed = StoryboardSchema.safeParse(lesson.storyboard);
  return parsed.success ? parsed.data.scenes : null;
}

async function signUrls(supabase, paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await supabase.storage.from(STUDIO_BUCKET).createSignedUrls(unique, SIGNED_URL_TTL_S);
  if (error || !Array.isArray(data)) return new Map();
  return new Map(data.filter((d) => d?.signedUrl && !d.error).map((d) => [d.path, d.signedUrl]));
}

// --- narration ------------------------------------------------------------------------------

/**
 * Voices every storyboard scene of a lesson with the project's voice. Scenes whose ready audio
 * already matches (same narration + voice + settings + model) are skipped unless `force`.
 * Media rows/files of scenes that no longer exist are removed.
 * @param {string} lessonId
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{ ok: true, media: ReturnType<typeof mapNarration>[], generated: number, skipped: number, failed: number } | { ok: false, reason: string, detail?: string }>}
 */
export async function generateLessonNarration(lessonId, { force = false } = {}) {
  const ctx = await loadLessonContext(lessonId);
  if (!ctx.ok) return ctx;
  const { session, lesson, project } = ctx;
  const { supabase } = session;

  if (!hasElevenLabs()) return fail("not_configured");
  const scenes = storyboardScenes(lesson);
  if (!scenes) return fail("invalid", "no_storyboard");
  const voice = resolveVoice(project.settings, project.language);
  if (!voice.voiceId) return fail("invalid", "no_voice");
  const model = ttsModel(voice.modelId);
  // What is actually sent to ElevenLabs (cleaned for the ear; see voice/speakable.js). Captions
  // come from the returned alignment, so they show this text too.
  const spokenScenes = scenes.map((sc) => ({ ...sc, narration: spokenNarration(sc.narration, project.language, { audioTags: model.audioTags }) }));
  const tooLong = spokenScenes.find((sc) => sc.narration.length > model.maxChars);
  if (tooLong) return fail("invalid", "narration_too_long");

  const { rows, error: readError } = await selectLessonNarration(supabase, lesson.id);
  if (readError) return fail("unknown");

  const plan = planNarration(scenes, rows, { voice, language: project.language, force: Boolean(force) });

  // 1) Stale rows (deleted scenes, duplicates): remove their files, then the rows.
  if (plan.stale.length) {
    const stalePaths = plan.stale.map((r) => r.storage_path).filter(Boolean);
    if (stalePaths.length) await supabase.storage.from(STUDIO_BUCKET).remove(stalePaths);
    await deleteNarrationRows(
      supabase,
      plan.stale.map((r) => r.id),
    );
  }

  // 2) Mark the scenes to (re)generate as "generating" so the UI can show progress.
  const todo = plan.items.filter((item) => item.action === "generate");
  const existingIds = todo.filter((i) => i.row).map((i) => i.row.id);
  const { error: markError } = await markNarrationRows(supabase, existingIds, { status: "generating", error: null });
  if (markError) return fail("unknown");
  const { rows: inserted, error: insertError } = await insertNarrationRows(
    supabase,
    todo
      .filter((i) => !i.row)
      .map((i) => ({
        project_id: project.id,
        lesson_id: lesson.id,
        kind: "narration",
        scene_id: i.scene.id,
        status: "generating",
        mime_type: MIME,
      })),
  );
  if (insertError) return fail("unknown");
  for (const row of inserted) {
    const item = todo.find((i) => !i.row && i.scene.id === row.scene_id);
    if (item) item.row = row;
  }

  // 3) Synthesize, a few at a time.
  let fatal = null;
  const format = outputFormat();
  const outcomes = await mapWithConcurrency(todo, NARRATION_CONCURRENCY, async (item) => {
    if (!item.row) return { ok: false, error: new Error("missing media row") };
    if (fatal) {
      await updateNarrationRow(supabase, item.row.id, { status: "failed", error: errorText(fatal) });
      return { ok: false, error: fatal };
    }
    try {
      const text = spokenScenes[item.index].narration;
      // previous/next text only matter for models with request stitching (never eleven_v3);
      // ttsBody drops them for the others.
      const { previousText, nextText } = model.stitching
        ? neighbourText(spokenScenes, item.index)
        : { previousText: "", nextText: "" };
      const tts = await textToSpeechWithTimestamps({
        voiceId: voice.voiceId,
        text,
        modelId: voice.modelId,
        voiceSettings: {
          stability: voice.stability,
          similarity_boost: voice.similarityBoost,
          style: voice.style,
          speed: voice.speed,
        },
        previousText,
        nextText,
        outputFormat: format,
        languageCode: project.language,
        // Same text + voice + settings -> same seed, so a re-generation sounds consistent.
        seed: Number.parseInt(item.hash.slice(0, 8), 16),
      });
      console.info(
        `[studio-voice] narrated lesson=${lesson.id} scene=${item.scene.id} model=${voice.modelId} voice=${voice.voiceId} chars=${text.length} ms=${Math.round(tts.durationMs)}`,
      );
      const words = NarrationAlignmentSchema.parse({
        words: alignmentToWords(tts.alignment ?? tts.normalizedAlignment),
      }).words;
      const path = narrationPath(project.id, lesson.id, item.scene.id, item.hash);

      const { error: uploadError } = await supabase.storage
        .from(STUDIO_BUCKET)
        .upload(path, tts.audio, { contentType: MIME, upsert: true, cacheControl: "3600" });
      if (uploadError) throw new Error(`upload failed: ${uploadError.message ?? "storage error"}`);

      const previousPath = item.row.storage_path;
      const { row, error } = await updateNarrationRow(supabase, item.row.id, {
        status: "ready",
        storage_path: path,
        mime_type: MIME,
        duration_ms: Math.max(0, Math.round(tts.durationMs)),
        source_hash: item.hash,
        error: null,
        meta: {
          words,
          voiceId: voice.voiceId,
          modelId: voice.modelId,
          characters: text.length,
          requestId: tts.requestId ?? null,
        },
      });
      if (error) throw new Error("could not save narration row");
      if (previousPath && previousPath !== path) {
        await supabase.storage.from(STUDIO_BUCKET).remove([previousPath]);
      }
      return { ok: true, row };
    } catch (err) {
      if (isFatal(err)) fatal = err;
      await updateNarrationRow(supabase, item.row.id, { status: "failed", error: errorText(err) });
      return { ok: false, error: err };
    }
  });

  const failures = outcomes.filter((o) => !o.ok);
  const { rows: finalRows } = await selectLessonNarration(supabase, lesson.id);
  const order = new Map(scenes.map((sc, i) => [sc.id, i]));
  const media = finalRows
    .map(mapNarration)
    .sort((a, b) => (order.get(a.sceneId) ?? 0) - (order.get(b.sceneId) ?? 0));

  if (todo.length && failures.length === todo.length) {
    return { ...failFrom(failures[0].error), media };
  }
  return {
    ok: true,
    media,
    generated: todo.length - failures.length,
    skipped: plan.items.length - todo.length,
    failed: failures.length,
  };
}

/**
 * Narration rows of a lesson (storyboard order) with short-lived signed URLs, plus a summary.
 * @param {string} lessonId
 */
export async function listLessonNarration(lessonId) {
  const ctx = await loadLessonContext(lessonId);
  if (!ctx.ok) return ctx;
  const { session, lesson, project } = ctx;
  const { rows, error } = await selectLessonNarration(session.supabase, lesson.id);
  if (error) return fail("unknown");

  const scenes = storyboardScenes(lesson) ?? [];
  const voice = resolveVoice(project.settings, project.language);
  const { items } = planNarration(scenes, rows, { voice, language: project.language });
  const urls = await signUrls(
    session.supabase,
    rows.filter((r) => r.status === "ready").map((r) => r.storage_path),
  );
  const byScene = new Map(items.map((i) => [i.scene.id, i]));

  const media = rows
    .filter((r) => byScene.has(r.scene_id))
    .map((r) => {
      const item = byScene.get(r.scene_id);
      return {
        ...mapNarration(r),
        url: r.status === "ready" ? (urls.get(r.storage_path) ?? "") : "",
        upToDate: r.status === "ready" && r.source_hash === item.hash,
      };
    })
    .sort((a, b) => byScene.get(a.sceneId).index - byScene.get(b.sceneId).index);

  return {
    ok: true,
    media,
    scenes: scenes.map((sc) => ({ id: sc.id, type: sc.type, heading: sc.heading, narration: sc.narration })),
    summary: summarizeNarration(scenes, rows, { voice, language: project.language }),
  };
}

/**
 * Everything the Voice tab needs for one project: voice settings, per-lesson narration status.
 * @param {string} projectId
 */
export async function getVoiceOverview(projectId) {
  if (!idSchema.safeParse(projectId).success) return fail("invalid");
  const s = await studioSession();
  if (!s) return fail("unauthenticated");
  const project = await getStudioProject(projectId);
  if (!project) return fail("not_found");
  const [lessons, media] = await Promise.all([
    listStudioLessons(project.id),
    selectProjectNarration(s.supabase, project.id),
  ]);
  const voice = resolveVoice(project.settings, project.language);
  const rowsByLesson = new Map();
  for (const row of media.rows) {
    const list = rowsByLesson.get(row.lesson_id) ?? [];
    list.push(row);
    rowsByLesson.set(row.lesson_id, list);
  }
  return {
    ok: true,
    configured: hasElevenLabs(),
    voice,
    savedVoice: readSettings(project.settings).voice,
    language: project.language,
    title: project.title,
    lessons: lessons.map((lesson) => {
      const scenes = storyboardScenes(lesson);
      return {
        id: lesson.id,
        title: lesson.title,
        moduleKey: lesson.moduleKey,
        position: lesson.position,
        storyboardStatus: lesson.storyboardStatus,
        hasStoryboard: Boolean(scenes),
        summary: summarizeNarration(scenes ?? [], rowsByLesson.get(lesson.id) ?? [], {
          voice,
          language: project.language,
        }),
      };
    }),
  };
}

// --- voices & settings ----------------------------------------------------------------------

const VOICE_CACHE_TTL_MS = 10 * 60 * 1000;
let voiceCache = null; // { key, at, voices }

/** Test hook. */
export function resetVoiceCache() {
  voiceCache = null;
}

/** The ElevenLabs voice library of the configured account (cached ~10 min per process). */
export async function listVoiceLibrary({ refresh = false } = {}) {
  const s = await studioSession();
  if (!s) return fail("unauthenticated");
  if (!hasElevenLabs()) return fail("not_configured");
  const key = getStudioConfig().ELEVENLABS_API_KEY;
  if (!refresh && voiceCache && voiceCache.key === key && Date.now() - voiceCache.at < VOICE_CACHE_TTL_MS) {
    return { ok: true, voices: voiceCache.voices };
  }
  try {
    const voices = await listVoices();
    voices.sort((a, b) => a.name.localeCompare(b.name));
    voiceCache = { key, at: Date.now(), voices };
    return { ok: true, voices };
  } catch (err) {
    return failFrom(err);
  }
}

export const VoiceInputSchema = VoiceSettingsSchema.extend({
  voiceId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/),
  voiceName: z.string().trim().max(120).default(""),
  modelId: z.enum(TTS_MODEL_IDS).default(DEFAULT_TTS_MODEL),
});

/**
 * Saves the narration voice into project settings.voice (other settings are preserved).
 * @param {string} projectId
 * @param {unknown} input VoiceSettingsSchema-shaped
 */
export async function saveVoiceSettings(projectId, input) {
  if (!idSchema.safeParse(projectId).success) return fail("invalid");
  const parsed = VoiceInputSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const s = await studioSession();
  if (!s) return fail("unauthenticated");
  const project = await getStudioProject(projectId);
  if (!project) return fail("not_found");

  const voice = VoiceSettingsSchema.parse(parsed.data);
  const settings = { ...readSettings(project.settings), voice };
  const result = await updateStudioProject(project.id, { settings });
  if (!result.ok) return result;
  return { ok: true, voice: result.project.settings.voice };
}

// --- preview --------------------------------------------------------------------------------

const PREVIEW_WINDOW_MS = 60_000;
const PREVIEW_LIMIT = 8;
const previewHits = new Map(); // userId -> timestamps

/** In-memory per-user limiter for previews (each costs ElevenLabs credits). Exported for tests. */
export function takePreviewSlot(userId, now = Date.now()) {
  const recent = (previewHits.get(userId) ?? []).filter((t) => now - t < PREVIEW_WINDOW_MS);
  if (recent.length >= PREVIEW_LIMIT) {
    previewHits.set(userId, recent);
    return false;
  }
  recent.push(now);
  previewHits.set(userId, recent);
  if (previewHits.size > 5000) previewHits.clear();
  return true;
}

/** Sample sentence in the course language used by "Test voice". */
export function sampleSentence(language, title = "") {
  const name = String(title ?? "").trim().slice(0, 80);
  if (language === "en") {
    return name
      ? `Welcome to "${name}". In this lesson we will take it step by step, with clear examples you can apply right away.`
      : "Welcome to this course. In this lesson we will take it step by step, with clear examples you can apply right away.";
  }
  return name
    ? `أهلًا بكم في دورة «${name}». في هذا الدرس سنمضي خطوةً بخطوة، مع أمثلةٍ واضحة يمكنكم تطبيقها مباشرة.`
    : "أهلًا بكم في هذه الدورة. في هذا الدرس سنمضي خطوةً بخطوة، مع أمثلةٍ واضحة يمكنكم تطبيقها مباشرة.";
}

export const PreviewInputSchema = z.object({
  projectId: idSchema,
  voiceId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/),
  modelId: z.enum(TTS_MODEL_IDS).default(DEFAULT_TTS_MODEL),
  stability: z.number().min(0).max(1).default(0.5),
  similarityBoost: z.number().min(0).max(1).default(0.75),
  style: z.number().min(0).max(1).default(0),
  speed: z.number().min(0.7).max(1.2).default(1),
  text: z.string().trim().max(300).optional(),
});

/**
 * Synthesizes a short sample (not stored). Returns the upstream audio stream.
 * @param {unknown} input PreviewInputSchema-shaped
 * @param {{ signal?: AbortSignal }} [options]
 */
export async function previewVoice(input, { signal } = {}) {
  const parsed = PreviewInputSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const s = await studioSession();
  if (!s) return fail("unauthenticated");
  const project = await getStudioProject(parsed.data.projectId);
  if (!project) return fail("not_found");
  if (!hasElevenLabs()) return fail("not_configured");
  if (!takePreviewSlot(s.user.id)) return fail("unavailable", "rate_limited");

  const v = parsed.data;
  try {
    const { body, contentType } = await textToSpeechStream({
      voiceId: v.voiceId,
      text: spokenNarration(v.text || sampleSentence(project.language, project.title), project.language, {
        audioTags: ttsModel(serverModelId()).audioTags,
      }),
      modelId: serverModelId(),
      voiceSettings: { stability: v.stability, similarity_boost: v.similarityBoost, style: v.style, speed: v.speed },
      outputFormat: "mp3_44100_128",
      languageCode: project.language,
      signal,
    });
    return { ok: true, body, contentType };
  } catch (err) {
    return failFrom(err);
  }
}
