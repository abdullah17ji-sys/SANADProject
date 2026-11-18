import { getStudioProject, listStudioLessons, studioSession } from "@/repositories/studio-repository";
import { createPublishRepository } from "@/repositories/studio-publish-repository";
import { computeReadiness, orderedLessons, parseContent, parseQuiz, parseSyllabus } from "./logic.js";

/**
 * Everything the Publish tab shows, as plain serialisable data (server-only, caller's session).
 * null = not signed in / project not found or not yours.
 */
export async function loadPublishOverview(projectId, deps = {}) {
  const session = deps.session ?? studioSession;
  const s = await session();
  if (!s) return null;
  const repo = (deps.repository ?? createPublishRepository)(s);
  const project = await (deps.getProject ?? getStudioProject)(projectId);
  if (!project) return null;

  const [lessons, videos, academies, lastJob, course] = await Promise.all([
    (deps.listLessons ?? listStudioLessons)(projectId),
    repo.listReadyVideos(projectId),
    repo.listAcademies(),
    repo.latestPublishJob(projectId),
    project.courseId ? repo.getCourse(project.courseId) : Promise.resolve(null),
  ]);

  const videoLessonIds = new Set(videos.map((v) => v.lessonId));
  const readiness = computeReadiness({ project, lessons, videoLessonIds, academies });
  const syllabus = parseSyllabus(project.syllabus);
  const rows = syllabus
    ? orderedLessons(syllabus, lessons).map((l) => ({
        key: l.row.lessonKey,
        number: l.number,
        title: l.entry.title,
        module: l.module.title,
        text: Boolean(parseContent(l.row.content)),
        quiz: Boolean(parseQuiz(l.row.quiz)),
        video: videoLessonIds.has(l.row.id),
      }))
    : [];

  return {
    project: {
      id: project.id,
      title: project.title,
      language: project.language,
      stage: project.stage,
      courseId: course ? course.id : null,
      publishedAt: project.publishedAt,
      academyId: project.academyId,
    },
    course: course ? { id: course.id, title: course.title, status: course.status } : null,
    academies,
    readiness,
    lessons: rows,
    lastJob: lastJob
      ? {
          status: lastJob.status,
          progress: lastJob.progress,
          updatedAt: lastJob.updatedAt,
          summary: lastJob.result?.summary ?? null,
        }
      : null,
  };
}
