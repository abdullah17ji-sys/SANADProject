import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readSettings } from "../schemas.js";
import {
  getStudioProject,
  listStudioLessons,
  studioSession,
  updateStudioProject,
} from "@/repositories/studio-repository";
import { createPublishRepository } from "@/repositories/studio-publish-repository";
import { buildLessonDeck, DECK_VERSION, PPTX_MIME } from "./pptx.js";
import {
  PUBLISH_MAPPING_VERSION,
  PublishOptionsSchema,
  courseFieldsFromBrief,
  coursePath,
  emptyMapping,
  finalExamTitle,
  materialTitle,
  orderedLessons,
  parseBrief,
  parseContent,
  parseQuiz,
  parseSyllabus,
  quizDuration,
  quizQuestionRows,
  quizTitle,
  readMapping,
  stableHash,
  videoExtension,
} from "./logic.js";

/**
 * Publish an AI Studio project as a real SANAD course (server-only).
 *
 * Runs entirely under the CALLER'S Supabase session (called from a Server Action), so RLS
 * decides everything: the course is created in the caller's own academy, files go into the
 * caller's own course folder, quizzes into the caller's own course.
 *
 * What it produces, in syllabus order:
 *   - the course (draft, free) from the brief — or, on re-publish, updates the same course;
 *   - per lesson: the rendered video (copied from "studio-media" into "course-materials") and the
 *     lesson notes as a .pptx reading deck (see ./pptx.js for why PPTX), as course materials
 *     titled "<module>.<lesson> <title>";
 *   - per lesson quiz and the final exam: quizzes + quiz_questions exactly as the instructor quiz
 *     editor stores them (see quizQuestionRows in ./logic.js).
 * Re-publishing is idempotent: see "WHERE THE STUDIO -> COURSE MAPPING LIVES" in ./logic.js.
 */

const BUSY_WINDOW_MS = 10 * 60 * 1000;

const defaultDeps = {
  session: studioSession,
  repository: createPublishRepository,
  getProject: getStudioProject,
  listLessons: listStudioLessons,
  updateProject: updateStudioProject,
  buildDeck: buildLessonDeck,
  randomId: randomUUID,
  now: () => new Date(),
  /** FR72: queue the new file for the course AI assistant. Best effort, never fails a publish. */
  scheduleIngestion: async (materialId) => {
    const { scheduleIngestion } = await import("@/lib/ai/rag/trigger");
    await scheduleIngestion(materialId);
  },
};

const idSchema = z.string().uuid();

/**
 * @param {string} projectId
 * @param {{ academyId?: string, includeVideos?: boolean, includeText?: boolean,
 *   includeQuizzes?: boolean, includeFinalExam?: boolean, publishQuizzes?: boolean }} [options]
 * @returns {Promise<{ ok: true, courseId: string, created: boolean, summary: object }
 *   | { ok: false, reason: string, detail?: string }>}
 */
export async function publishProject(projectId, options = {}, deps = defaultDeps) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const parsedOptions = PublishOptionsSchema.safeParse(options ?? {});
  if (!parsedOptions.success) return { ok: false, reason: "invalid" };
  const opts = parsedOptions.data;

  const s = await deps.session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const repo = deps.repository(s);

  const project = await deps.getProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };

  const brief = parseBrief(project.brief);
  const syllabus = parseSyllabus(project.syllabus);
  // Lesson-by-lesson projects may have no brief: the course fields then come from the project.
  if (!syllabus) return { ok: false, reason: "invalid", detail: "not_ready" };
  const lessons = orderedLessons(syllabus, await deps.listLessons(projectId));
  if (!lessons.length) return { ok: false, reason: "invalid", detail: "not_ready" };

  const latest = await repo.latestPublishJob(projectId);
  if (
    latest &&
    (latest.status === "running" || latest.status === "queued") &&
    deps.now().getTime() - new Date(latest.updatedAt).getTime() < BUSY_WINDOW_MS
  ) {
    return { ok: false, reason: "unavailable", detail: "busy" };
  }

  // --- the course ------------------------------------------------------------------------
  const fields = courseFieldsFromBrief(project, brief);
  const existing = project.courseId ? await repo.getCourse(project.courseId) : null;
  let academyId = existing?.academyId ?? null;
  if (!existing) {
    const academies = await repo.listAcademies();
    const owned = new Set(academies.map((a) => a.id));
    if (opts.academyId && !owned.has(opts.academyId)) return { ok: false, reason: "forbidden", detail: "academy" };
    academyId =
      opts.academyId ?? (project.academyId && owned.has(project.academyId) ? project.academyId : academies[0]?.id);
    if (!academyId) return { ok: false, reason: "forbidden", detail: "no_academy" };
  }

  const jobResult = await repo.createPublishJob(projectId);
  if (!jobResult.ok) return { ok: false, reason: normalize(jobResult.reason) };
  const job = jobResult.job;
  const progress = async (value, message) => {
    try {
      await repo.updatePublishJob(job.id, { progress: Math.max(0, Math.min(100, Math.round(value))), message });
    } catch {
      // progress is cosmetic
    }
  };

  let courseId;
  let created = false;
  // A course the instructor picked or quick-created (settings.origin) is theirs to describe:
  // publishing only adds lessons to it. Older projects keep the course in sync with the brief.
  const ownsCourseFields = !readSettings(project.settings).origin;
  if (existing) {
    courseId = existing.id;
    if (ownsCourseFields && brief) {
      const updated = await repo.updateCourse(courseId, fields);
      if (!updated.ok) return failJob(repo, job, updated.reason, null);
    }
  } else {
    await progress(3, "course");
    const inserted = await repo.insertCourse({ academyId, ...fields });
    if (!inserted.ok) return failJob(repo, job, inserted.reason, null);
    courseId = inserted.id;
    created = true;
    // Link it right away: if anything below fails, a retry updates this course instead of
    // creating a second one.
    await deps.updateProject(projectId, { courseId, academyId });
  }

  const previous = created
    ? emptyMapping(courseId)
    : readMapping((await repo.latestMappingJob(projectId, courseId))?.result, courseId);
  const mapping = { version: PUBLISH_MAPPING_VERSION, courseId, lessons: {}, finalExam: {} };

  const summary = {
    materials: { created: 0, updated: 0, unchanged: 0, removed: 0 },
    quizzes: { created: 0, updated: 0, unchanged: 0, removed: 0 },
    skippedQuestions: 0,
    lessons: lessons.length,
    warnings: [],
  };
  const warn = (lessonKey, item, reason) => summary.warnings.push({ lessonKey, item, reason });

  try {
    const [materialPaths, quizIds, videos] = await Promise.all([
      repo.courseMaterialPaths(courseId),
      repo.courseQuizIds(courseId),
      opts.includeVideos ? repo.listReadyVideos(projectId) : Promise.resolve([]),
    ]);
    if (!materialPaths || !quizIds) throw new Error("course rows unreadable");
    const videoByLesson = new Map(videos.map((v) => [v.lessonId, v]));
    const settings = readSettings(project.settings);
    const ingest = [];
    // Studio materials go after the course's own materials (those not published by the Studio).
    const studioIds = new Set(
      Object.values(previous.lessons).flatMap((l) => [l.videoMaterialId, l.textMaterialId].filter(Boolean)),
    );
    let order = 0;
    if (repo.courseMaterialOrders) {
      const own = ((await repo.courseMaterialOrders(courseId)) ?? []).filter((m) => !studioIds.has(m.id));
      if (own.length) order = Math.max(...own.map((m) => Number(m.order) || 0)) + 1;
    }

    // ---- one material (video or notes deck) -------------------------------------------
    const syncMaterial = async ({ prevId, prevHash, hash, title, type, ext, mimeType, produce, lessonKey, item }) => {
      const position = order++;
      const exists = Boolean(prevId && materialPaths.has(prevId));
      if (exists && prevHash === hash) {
        const meta = await repo.updateMaterialMeta(prevId, courseId, { title, order: position });
        if (!meta.ok) warn(lessonKey, item, meta.reason);
        summary.materials.unchanged++;
        return { id: prevId, hash };
      }
      const path = coursePath(courseId, deps.randomId(), ext);
      const file = await produce(path);
      if (!file.ok) {
        warn(lessonKey, item, file.reason);
        return exists ? { id: prevId, hash: prevHash } : {};
      }
      const row = { path, title, type, sizeBytes: file.sizeBytes, mimeType, order: position };
      if (exists) {
        const replaced = await repo.replaceMaterialFile(prevId, courseId, row);
        if (!replaced.ok) {
          await repo.removeCourseFiles([path]);
          warn(lessonKey, item, replaced.reason);
          return { id: prevId, hash: prevHash };
        }
        await repo.removeCourseFiles([materialPaths.get(prevId)]);
        summary.materials.updated++;
        ingest.push(prevId);
        return { id: prevId, hash };
      }
      const inserted = await repo.insertMaterial({ courseId, ...row });
      if (!inserted.ok) {
        await repo.removeCourseFiles([path]);
        warn(lessonKey, item, inserted.reason);
        return {};
      }
      summary.materials.created++;
      ingest.push(inserted.id);
      return { id: inserted.id, hash };
    };

    /** Keeps a material published earlier (option off / source missing), in its new place. */
    const keepMaterial = async (prevId, prevHash, title) => {
      if (!prevId || !materialPaths.has(prevId)) return {};
      await repo.updateMaterialMeta(prevId, courseId, { title, order: order++ });
      return { id: prevId, hash: prevHash };
    };

    // ---- one quiz ---------------------------------------------------------------------
    const syncQuiz = async ({ prevId, prevHash, quiz, title, lessonKey, item }) => {
      const { rows, skipped } = quizQuestionRows(quiz);
      summary.skippedQuestions += skipped;
      const exists = Boolean(prevId && quizIds.has(prevId));
      if (!rows.length) {
        warn(lessonKey, item, "invalid_output");
        return exists ? { id: prevId, hash: prevHash } : {};
      }
      const hash = stableHash({ title, rows });
      if (exists && prevHash === hash) {
        summary.quizzes.unchanged++;
        return { id: prevId, hash };
      }
      const duration = quizDuration(rows.length);
      if (exists) {
        const meta = await repo.updateQuiz(prevId, courseId, { title, duration });
        const questions = meta.ok ? await repo.replaceQuizQuestions(prevId, rows) : meta;
        if (!questions.ok) {
          warn(lessonKey, item, questions.reason);
          return { id: prevId, hash: prevHash };
        }
        summary.quizzes.updated++;
        return { id: prevId, hash };
      }
      const inserted = await repo.insertQuiz({ courseId, title, duration });
      if (!inserted.ok) {
        warn(lessonKey, item, inserted.reason);
        return {};
      }
      const questions = await repo.replaceQuizQuestions(inserted.id, rows);
      if (!questions.ok) {
        await repo.deleteQuizzes(courseId, [inserted.id]);
        warn(lessonKey, item, questions.reason);
        return {};
      }
      if (opts.publishQuizzes) {
        const status = await repo.setQuizStatus(inserted.id, courseId, "published");
        if (!status.ok) warn(lessonKey, item, status.reason);
      }
      summary.quizzes.created++;
      return { id: inserted.id, hash };
    };

    // ---- lessons, in syllabus order ----------------------------------------------------
    for (let i = 0; i < lessons.length; i++) {
      const lesson = lessons[i];
      const key = lesson.row.lessonKey;
      const prev = previous.lessons[key] ?? {};
      // Registered before any write so a failure mid-lesson still records what was created.
      const cur = {};
      mapping.lessons[key] = cur;
      await progress(5 + (85 * i) / lessons.length, `lesson ${i + 1}/${lessons.length}`);

      // Video
      const videoTitle = materialTitle("video", lesson, project.language);
      const media = opts.includeVideos ? videoByLesson.get(lesson.row.id) : null;
      const video = media
        ? await syncMaterial({
            prevId: prev.videoMaterialId,
            prevHash: prev.videoHash,
            hash: stableHash({ media: media.id, path: media.storagePath, at: media.updatedAt }),
            title: videoTitle,
            type: "video",
            ext: videoExtension(media),
            mimeType: media.mimeType || "video/mp4",
            lessonKey: key,
            item: "video",
            produce: async (path) => {
              const copied = await repo.copyStudioFileToCourse(media.storagePath, path, media.mimeType || "video/mp4");
              return copied.ok ? { ok: true, sizeBytes: copied.sizeBytes ?? media.sizeBytes ?? null } : copied;
            },
          })
        : await keepMaterial(prev.videoMaterialId, prev.videoHash, videoTitle);
      if (video.id) Object.assign(cur, { videoMaterialId: video.id, videoHash: video.hash });

      // Lesson notes deck
      const textTitle = materialTitle("text", lesson, project.language);
      const content = opts.includeText ? parseContent(lesson.row.content) : null;
      let text;
      if (content) {
        const deckInput = {
          language: project.language,
          lessonTitle: lesson.entry.title,
          lessonNumber: lesson.number,
          courseTitle: fields.title,
          moduleTitle: lesson.module.title,
          brand: settings.brand,
          content,
        };
        text = await syncMaterial({
          prevId: prev.textMaterialId,
          prevHash: prev.textHash,
          hash: stableHash({ v: DECK_VERSION, ...deckInput }),
          title: textTitle,
          type: "presentation",
          ext: "pptx",
          mimeType: PPTX_MIME,
          lessonKey: key,
          item: "text",
          produce: async (path) => {
            const { buffer } = await deps.buildDeck(deckInput);
            const uploaded = await repo.uploadCourseFile(path, buffer, PPTX_MIME);
            return uploaded.ok ? { ok: true, sizeBytes: buffer.length } : uploaded;
          },
        });
      } else {
        text = await keepMaterial(prev.textMaterialId, prev.textHash, textTitle);
      }
      if (text.id) Object.assign(cur, { textMaterialId: text.id, textHash: text.hash });

      // Lesson quiz
      const quiz = opts.includeQuizzes ? parseQuiz(lesson.row.quiz) : null;
      const quizResult = quiz
        ? await syncQuiz({
            prevId: prev.quizId,
            prevHash: prev.quizHash,
            quiz,
            title: quizTitle(lesson, quiz, project.language),
            lessonKey: key,
            item: "quiz",
          })
        : prev.quizId && quizIds.has(prev.quizId)
          ? { id: prev.quizId, hash: prev.quizHash }
          : {};
      if (quizResult.id) Object.assign(cur, { quizId: quizResult.id, quizHash: quizResult.hash });
    }

    // ---- final exam -------------------------------------------------------------------
    await progress(92, "final exam");
    const exam = opts.includeFinalExam ? parseQuiz(project.finalExam) : null;
    const prevExam = previous.finalExam ?? {};
    const examResult = exam
      ? await syncQuiz({
          prevId: prevExam.quizId,
          prevHash: prevExam.quizHash,
          quiz: exam,
          title: finalExamTitle(exam, fields.title, project.language),
          lessonKey: null,
          item: "finalExam",
        })
      : prevExam.quizId && quizIds.has(prevExam.quizId)
        ? { id: prevExam.quizId, hash: prevExam.quizHash }
        : {};
    if (examResult.id) mapping.finalExam = { quizId: examResult.id, quizHash: examResult.hash };

    // ---- lessons that left the syllabus ----------------------------------------------
    const goneMaterials = [];
    const goneQuizzes = [];
    for (const [key, entry] of Object.entries(previous.lessons)) {
      if (mapping.lessons[key]) continue;
      for (const id of [entry.videoMaterialId, entry.textMaterialId]) {
        if (id && materialPaths.has(id)) goneMaterials.push(id);
      }
      if (entry.quizId && quizIds.has(entry.quizId)) goneQuizzes.push(entry.quizId);
    }
    if (goneMaterials.length) {
      const removed = await repo.deleteMaterials(courseId, goneMaterials);
      if (removed.ok) summary.materials.removed += goneMaterials.length;
      else warn(null, "cleanup", removed.reason);
    }
    if (goneQuizzes.length) {
      const removed = await repo.deleteQuizzes(courseId, goneQuizzes);
      if (removed.ok) summary.quizzes.removed += goneQuizzes.length;
      else warn(null, "cleanup", removed.reason);
    }

    for (const materialId of ingest) {
      try {
        await deps.scheduleIngestion(materialId);
      } catch {
        // The RAG worker's orphan sweep picks up anything left queued.
      }
    }

    const publishedAt = deps.now().toISOString();
    const saved = await deps.updateProject(projectId, { courseId, stage: "published", publishedAt });
    if (!saved.ok) throw new Error(`project update failed: ${saved.reason}`);

    await repo.updatePublishJob(job.id, {
      status: "succeeded",
      progress: 100,
      message: "done",
      result: { ...mapping, publishedAt, created, summary },
      error: null,
    });
    return { ok: true, courseId, created, summary };
  } catch (error) {
    console.error("[studio] publish failed", projectId, error?.message);
    // Keep what was created so far: the next publish updates it instead of duplicating it.
    // Lessons not reached yet keep their previous mapping.
    const partial = {
      ...mapping,
      lessons: Object.fromEntries(
        [...new Set([...Object.keys(previous.lessons), ...Object.keys(mapping.lessons)])].map((key) => [
          key,
          { ...previous.lessons[key], ...mapping.lessons[key] },
        ]),
      ),
      finalExam: mapping.finalExam?.quizId ? mapping.finalExam : previous.finalExam,
      summary,
    };
    return failJob(repo, job, "unknown", partial, error?.message, courseId);
  }
}

const REASONS = new Set(["unauthenticated", "not_found", "invalid", "forbidden", "unavailable", "unknown"]);
const normalize = (reason) => (REASONS.has(reason) ? reason : "unknown");

async function failJob(repo, job, rawReason, result, message, courseId) {
  const reason = normalize(rawReason);
  try {
    await repo.updatePublishJob(job.id, {
      status: "failed",
      message: "failed",
      error: String(message || reason).slice(0, 1000),
      ...(result ? { result } : {}),
    });
  } catch {
    // nothing more to do
  }
  return courseId ? { ok: false, reason, courseId } : { ok: false, reason };
}
