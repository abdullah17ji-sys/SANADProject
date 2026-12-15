import { createHash } from "node:crypto";
import { DEFAULT_TTS_MODEL, ttsModel } from "@/lib/elevenlabs/models";
import { stripAudioTags } from "@/lib/elevenlabs/audio-tags";
import { speakableText } from "@/lib/studio/voice/speakable";

/**
 * Pure narration planning (server-side: uses node:crypto). Decides which storyboard scenes need
 * new audio, which can be reused, and which media rows are stale.
 */

/** Bump when the synthesis pipeline changes in a way that should invalidate cached audio. */
export const NARRATION_HASH_VERSION = "n1";

/**
 * The exact text sent to text-to-speech for a scene (Markdown/emoji/URL clean-up, spoken symbols,
 * spacing between Arabic and Latin words). Falls back to the trimmed narration if the clean-up
 * would leave nothing to say. Deterministic, so hashes stay stable between runs.
 * @param {string} narration
 * @param {string} [language]
 * @param {{ audioTags?: boolean }} [options] keep [audio tags] (Eleven v3/v4 only)
 */
export function spokenNarration(narration, language = "", options = {}) {
  const raw = String(narration ?? "").trim();
  return speakableText(raw, language, options) || (options.audioTags ? raw : stripAudioTags(raw)) || raw;
}

/**
 * sha256 of everything that changes the audio: the SPOKEN narration text (see spokenNarration,
 * so a scene is only outdated when what is actually said changes), the voice and its settings,
 * the model and the language hint. Neighbour text (previous/next) is deliberately NOT part of
 * it: editing one scene must not re-voice the whole lesson.
 * @param {string} narration
 * @param {{ voiceId: string, modelId?: string, stability?: number, similarityBoost?: number, style?: number, speed?: number }} voice
 * @param {string} [language]
 */
export function narrationHash(narration, voice, language = "") {
  const payload = JSON.stringify([
    NARRATION_HASH_VERSION,
    spokenNarration(narration, language, { audioTags: ttsModel(voice?.modelId).audioTags }),
    voice?.voiceId ?? "",
    voice?.modelId || DEFAULT_TTS_MODEL,
    round(voice?.stability),
    round(voice?.similarityBoost),
    round(voice?.style),
    round(voice?.speed),
    language,
  ]);
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

const round = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 1000) / 1000 : null);

/** <projectId>/narration/<lessonId>/<sceneId>-<hash8>.mp3 (first segment = project id for RLS). */
export function narrationPath(projectId, lessonId, sceneId, hash) {
  return `${projectId}/narration/${lessonId}/${sceneId}-${String(hash).slice(0, 8)}.mp3`;
}

/**
 * @typedef {{ id: string, scene_id: string | null, source_hash: string | null, status: string, storage_path: string | null }} MediaRow
 * @typedef {{ id: string, narration: string }} PlanScene
 */

/**
 * @param {PlanScene[]} scenes storyboard scenes in order
 * @param {MediaRow[]} rows existing narration rows of the lesson
 * @param {{ voice: object, language?: string, force?: boolean }} options
 * @returns {{
 *   items: { scene: PlanScene, index: number, hash: string, row: MediaRow | null, action: "skip" | "generate" }[],
 *   stale: MediaRow[],
 * }}
 *   items: one per scene; `row` is the row to reuse/update for that scene.
 *   stale: rows to delete (scene removed, or duplicate rows of one scene).
 */
export function planNarration(scenes, rows, { voice, language = "", force = false }) {
  const byScene = new Map();
  const stale = [];
  for (const row of rows ?? []) {
    if (!row?.scene_id) {
      stale.push(row);
      continue;
    }
    const list = byScene.get(row.scene_id) ?? [];
    list.push(row);
    byScene.set(row.scene_id, list);
  }

  const sceneIds = new Set();
  const items = scenes.map((scene, index) => {
    sceneIds.add(scene.id);
    const hash = narrationHash(scene.narration, voice, language);
    const candidates = byScene.get(scene.id) ?? [];
    // Prefer a ready row with the same hash, then any ready row, then whatever exists.
    const keep =
      candidates.find((r) => r.status === "ready" && r.source_hash === hash) ??
      candidates.find((r) => r.status === "ready") ??
      candidates[0] ??
      null;
    for (const r of candidates) if (r !== keep) stale.push(r);
    const upToDate = keep && keep.status === "ready" && keep.source_hash === hash && keep.storage_path;
    return { scene, index, hash, row: keep, action: upToDate && !force ? "skip" : "generate" };
  });

  for (const [sceneId, list] of byScene) {
    if (!sceneIds.has(sceneId)) stale.push(...list);
  }
  return { items, stale };
}

/** Neighbour narration for natural prosody across scene boundaries (trimmed to a sane size). */
export function neighbourText(scenes, index, maxChars = 600) {
  const prev = scenes[index - 1]?.narration ?? "";
  const next = scenes[index + 1]?.narration ?? "";
  return {
    previousText: prev ? prev.slice(-maxChars) : "",
    nextText: next ? next.slice(0, maxChars) : "",
  };
}

/** Runs `worker` over `items` with at most `limit` in flight; preserves result order. */
export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(lanes);
  return results;
}

/** Status summary of one lesson's narration, for the UI and the pipeline. */
export function summarizeNarration(scenes, rows, { voice, language = "" }) {
  const total = scenes.length;
  let ready = 0;
  let outdated = 0;
  let failed = 0;
  let generating = 0;
  let durationMs = 0;
  const { items } = planNarration(scenes, rows, { voice, language });
  for (const item of items) {
    const row = item.row;
    if (!row) continue;
    if (row.status === "ready") {
      ready++;
      durationMs += Number(row.duration_ms) || 0;
      if (item.action === "generate") outdated++;
    } else if (row.status === "failed") failed++;
    else if (row.status === "generating" || row.status === "pending") generating++;
  }
  return { total, ready, outdated, failed, generating, durationMs };
}
