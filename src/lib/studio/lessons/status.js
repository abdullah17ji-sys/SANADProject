/**
 * Pure helpers about lesson content state, shared by the Lessons tab (browser) and the service.
 * Browser-safe: no server imports.
 */

/**
 * A lesson stuck in "generating" longer than this was abandoned (request killed, tab closed,
 * server restarted). It is treated as missing so it can be generated again.
 */
export const STALE_GENERATING_MS = 8 * 60 * 1000;

export function isStaleGenerating(lesson, now = Date.now()) {
  if (lesson?.contentStatus !== "generating") return false;
  const updated = Date.parse(lesson.updatedAt ?? "");
  return !Number.isFinite(updated) || now - updated > STALE_GENERATING_MS;
}

/** Effective status for display: a stale "generating" shows as "failed". */
export function displayStatus(lesson, now = Date.now()) {
  if (isStaleGenerating(lesson, now)) return "failed";
  const status = lesson?.contentStatus;
  return ["empty", "generating", "ready", "failed"].includes(status) ? status : "empty";
}

/** Lessons that "Generate all missing" should write: empty, failed, or abandoned. */
export function needsContent(lesson, now = Date.now()) {
  const status = displayStatus(lesson, now);
  const hasContent = lesson.hasContent ?? Boolean(lesson.content?.markdown);
  return status === "empty" || status === "failed" || (status === "ready" && !hasContent);
}

/**
 * The slice of a lesson row the Lessons list needs (not the whole body, quiz and storyboard of
 * every lesson). Used by the page and to merge Server Action results on the client.
 */
export function toListLesson(lesson) {
  return {
    id: lesson.id,
    moduleKey: lesson.moduleKey,
    lessonKey: lesson.lessonKey,
    position: lesson.position,
    title: lesson.title,
    contentStatus: lesson.contentStatus,
    hasContent: lesson.hasContent ?? Boolean(lesson.content?.markdown),
    readingMinutes: lesson.readingMinutes ?? lesson.content?.readingMinutes ?? null,
    error: lesson.error ?? null,
    updatedAt: lesson.updatedAt,
  };
}

export function countByStatus(lessons, now = Date.now()) {
  const counts = { empty: 0, generating: 0, ready: 0, failed: 0, total: 0 };
  for (const lesson of lessons ?? []) {
    counts[displayStatus(lesson, now)]++;
    counts.total++;
  }
  return counts;
}

/**
 * Lessons grouped under their syllabus module, in syllabus order. Lesson rows whose module is
 * no longer in the syllabus (not re-synced yet) land in a trailing group with module = null.
 *
 * @param {{ modules?: Array<{ id: string, title: string, summary?: string, lessons: Array<object> }> } | null} syllabus
 * @param {Array<{ moduleKey: string, lessonKey: string, position: number }>} lessons
 * @returns {Array<{ module: object | null, lessons: Array<{ row: object, entry: object | null, number: number }> }>}
 */
export function groupLessonsByModule(syllabus, lessons) {
  const modules = syllabus?.modules ?? [];
  const rows = [...(lessons ?? [])].sort((a, b) => a.position - b.position);
  const byModule = new Map(modules.map((m) => [m.id, []]));
  const orphans = [];
  for (const row of rows) {
    const bucket = byModule.get(row.moduleKey);
    if (bucket) bucket.push(row);
    else orphans.push(row);
  }
  let number = 0;
  const groups = modules
    .map((mod) => ({
      module: mod,
      lessons: byModule.get(mod.id).map((row) => ({
        row,
        entry: mod.lessons.find((l) => l.id === row.lessonKey) ?? null,
        number: ++number,
      })),
    }))
    .filter((g) => g.lessons.length > 0);
  if (orphans.length) {
    groups.push({
      module: null,
      lessons: orphans.map((row) => ({ row, entry: null, number: ++number })),
    });
  }
  return groups;
}

/**
 * Rough reading time of a lesson: ~200 words/min in English, ~150 in Arabic (longer words,
 * slower reading of technical text), plus a little for code and tables.
 */
export function estimateReadingMinutes(content, language = "en") {
  const parts = [
    content?.markdown ?? "",
    ...(content?.examples ?? []).map((e) => `${e.title} ${e.body}`),
    content?.activity ?? "",
  ];
  const text = parts.join("\n");
  const words = text.split(/\s+/).filter(Boolean).length;
  const codeBlocks = Math.floor((text.match(/^ {0,3}(```|~~~)/gm)?.length ?? 0) / 2);
  const wpm = language === "ar" ? 150 : 200;
  return Math.min(240, Math.max(1, Math.round(words / wpm + codeBlocks * 0.5)));
}

export const FAILURE_REASONS = [
  "invalid",
  "unauthenticated",
  "not_found",
  "not_configured",
  "timeout",
  "unavailable",
  "invalid_output",
  "forbidden",
  "unknown",
];

/**
 * The failure reason recorded in studio_lessons.error ("<reason>: <detail>", see the service).
 * Anything else (including a missing error on an interrupted run) maps to "interrupted"/"unknown".
 */
export function errorReason(error) {
  if (!error) return "interrupted";
  const reason = String(error).split(":")[0].trim();
  return FAILURE_REASONS.includes(reason) ? reason : "unknown";
}
