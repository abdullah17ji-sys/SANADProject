import { isNarrated, syllabusLessonCount } from "@/lib/studio/pipeline/plan";

/**
 * Numbers behind the overview page's pipeline cards. Pure; safe in the browser.
 *
 * Card state: "done" (complete), "partial" (started), "todo" (nothing yet), "off" (cannot run
 * on this server, e.g. no ElevenLabs key).
 */

export const OVERVIEW_STAGES = [
  { key: "idea", tab: "brief" },
  { key: "brief", tab: "brief" },
  { key: "syllabus", tab: "syllabus" },
  { key: "content", tab: "lessons" },
  { key: "assessments", tab: "assessments" },
  { key: "storyboard", tab: "storyboard" },
  { key: "voice", tab: "voice" },
  { key: "video", tab: "video" },
  { key: "publish", tab: "publish" },
];

const fraction = (done, total) => (total > 0 ? (done >= total ? "done" : done > 0 ? "partial" : "todo") : "todo");

/**
 * Narration coverage per lesson from studio_media rows: a lesson is narrated when every scene
 * of its storyboard has a ready narration.
 * @param {Array<{ id: string, storyboard?: { scenes?: Array<{ id: string }> } | null }>} lessons
 * @param {Array<{ lessonId: string | null, kind: string, sceneId: string | null, status: string }>} media
 * @returns {Record<string, { ready: number, total: number }>}
 */
export function narrationCoverage(lessons, media) {
  const readyScenes = new Map();
  for (const m of media ?? []) {
    if (m.kind !== "narration" || m.status !== "ready" || !m.lessonId || !m.sceneId) continue;
    if (!readyScenes.has(m.lessonId)) readyScenes.set(m.lessonId, new Set());
    readyScenes.get(m.lessonId).add(m.sceneId);
  }
  const out = {};
  for (const lesson of lessons ?? []) {
    const scenes = lesson.storyboard?.scenes ?? [];
    const ready = readyScenes.get(lesson.id);
    out[lesson.id] = {
      total: scenes.length,
      ready: scenes.filter((s) => ready?.has(s.id)).length,
    };
  }
  return out;
}

/** Lesson ids with a ready rendered video. */
export function renderedLessons(media) {
  return new Set(
    (media ?? []).filter((m) => m.kind === "video" && m.status === "ready" && m.lessonId).map((m) => m.lessonId),
  );
}

/** Course facts shown beside the pipeline. */
export function projectFacts(project, lessons) {
  const modules = project?.syllabus?.modules ?? [];
  const minutes = modules.reduce(
    (sum, m) => sum + (m.lessons ?? []).reduce((s, l) => s + (Number(l.durationMinutes) || 0), 0),
    0,
  );
  return {
    language: project?.language ?? "ar",
    level: project?.brief?.level ?? project?.level ?? "beginner",
    audience: project?.brief?.audience || project?.audience || "",
    modules: modules.length,
    lessons: lessons?.length || syllabusLessonCount(project?.syllabus),
    minutes,
    estimatedHours: project?.brief?.estimatedHours ?? null,
  };
}

/**
 * One entry per OVERVIEW_STAGES item: { key, tab, state, done?, total?, extra? }.
 * @param {{ project: object, lessons: object[], media: object[], capabilities: { ai: boolean, voice: boolean } }} input
 */
export function computeStageStats({ project, lessons = [], media = [], capabilities = { ai: true, voice: true } }) {
  const total = lessons.length;
  const count = (pred) => lessons.filter(pred).length;
  const narration = narrationCoverage(lessons, media);
  const videos = renderedLessons(media);

  const content = count((l) => l.contentStatus === "ready");
  const quizzes = count((l) => l.quizStatus === "ready");
  const storyboards = count((l) => l.storyboardStatus === "ready");
  const voiced = count((l) => isNarrated(narration[l.id]));
  const rendered = count((l) => videos.has(l.id));
  const hasExam = Boolean(project?.finalExam);
  const failed = {
    content: count((l) => l.contentStatus === "failed"),
    assessments: count((l) => l.quizStatus === "failed"),
    storyboard: count((l) => l.storyboardStatus === "failed"),
  };
  const modules = project?.syllabus?.modules?.length ?? 0;
  const published = Boolean(project?.courseId) || project?.stage === "published";

  const assessState =
    total === 0 ? "todo" : quizzes >= total && hasExam ? "done" : quizzes > 0 || hasExam ? "partial" : "todo";

  const byKey = {
    idea: { state: project?.idea ? "done" : "todo" },
    brief: { state: project?.brief ? "done" : "todo" },
    syllabus: { state: total > 0 ? "done" : "todo", done: total, total, extra: { modules } },
    content: { state: fraction(content, total), done: content, total, failed: failed.content },
    assessments: {
      state: assessState,
      done: quizzes,
      total,
      failed: failed.assessments,
      extra: { finalExam: hasExam },
    },
    storyboard: { state: fraction(storyboards, total), done: storyboards, total, failed: failed.storyboard },
    voice: { state: !capabilities.voice ? "off" : fraction(voiced, total), done: voiced, total },
    video: { state: fraction(rendered, total), done: rendered, total },
    publish: { state: published ? "done" : "todo" },
  };

  return OVERVIEW_STAGES.map((s) => ({ ...s, failed: 0, ...byKey[s.key] }));
}

/** Overall completion (0-100) across the generation stages, for the header ring. */
export function overallCompletion(stats) {
  const weights = { idea: 1, brief: 1, syllabus: 1, content: 3, assessments: 2, storyboard: 2, voice: 2, video: 2, publish: 1 };
  let sum = 0;
  let max = 0;
  for (const s of stats) {
    if (s.state === "off") continue;
    const w = weights[s.key] ?? 1;
    max += w;
    if (s.total > 0 && s.done !== undefined && s.key !== "syllabus") sum += w * Math.min(1, s.done / s.total);
    else if (s.state === "done") sum += w;
  }
  return max ? Math.round((sum / max) * 100) : 0;
}
