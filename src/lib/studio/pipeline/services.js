import { generateBrief } from "@/lib/studio/brief/service";
import { generateSyllabus } from "@/lib/studio/syllabus/service";
import { generateLessonContent } from "@/lib/studio/lessons/service";
import { generateLessonQuiz, generateFinalExam } from "@/lib/studio/assessments/service";
import { generateStoryboard } from "@/lib/studio/storyboard/service";
import { generateLessonNarration } from "@/lib/studio/voice/service";

/**
 * The AI Studio service contract functions the full-course pipeline orchestrates. Server-only
 * (each one runs under the caller's Supabase session). Collected here so the workflow gets
 * them by injection and tests can swap them out.
 */
export const pipelineServices = {
  generateBrief,
  generateSyllabus,
  generateLessonContent,
  generateLessonQuiz,
  generateStoryboard,
  generateLessonNarration,
  generateFinalExam,
};
