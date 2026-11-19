import { z } from "zod";

/**
 * AI Studio data contracts. These are the shapes stored in the jsonb columns of the studio_*
 * tables (supabase/migrations/20261118090000_ai_studio.sql) and passed between features:
 *
 *   idea -> Brief -> Syllabus -> LessonContent -> Quiz
 *                                             \-> Storyboard -> narration (ElevenLabs)
 *                                                            -> VideoProps (Remotion) -> MP4
 *
 * Every model output is validated against these before it is saved. Keep them stable: several
 * features read what another one writes. Add optional fields rather than renaming existing ones.
 * Safe to import in the browser (no secrets, no server code).
 */

export const LANGUAGES = ["ar", "en"];
export const LEVELS = ["beginner", "intermediate", "advanced"];
export const STAGES = ["idea", "brief", "syllabus", "content", "media", "ready", "published", "archived"];
export const ASSET_STATUSES = ["empty", "generating", "ready", "failed"];

/** Stable short ids for syllabus items: "m1", "m1-l2", "s3"... */
export const KeySchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*$/i, "letters, digits and dashes only");

const text = (max) => z.string().trim().min(1).max(max);

// --- Idea & brief ---------------------------------------------------------------------------

export const IdeaInputSchema = z.object({
  idea: text(4000),
  language: z.enum(LANGUAGES).default("ar"),
  audience: z.string().trim().max(500).default(""),
  level: z.enum(LEVELS).default("beginner"),
  /** Rough total length the instructor wants, in hours. */
  targetHours: z.number().min(0.5).max(100).optional(),
});

export const BriefSchema = z.object({
  title: text(200),
  subtitle: z.string().trim().max(300).default(""),
  description: text(3000),
  audience: text(500),
  level: z.enum(LEVELS),
  prerequisites: z.array(text(300)).max(10).default([]),
  /** "By the end of this course you will be able to ..." */
  outcomes: z.array(text(300)).min(2).max(12),
  /** Alternative titles the instructor can pick from. */
  titleOptions: z.array(text(200)).max(6).default([]),
  estimatedHours: z.number().min(0.5).max(100),
  category: z.string().trim().max(100).default(""),
  tags: z.array(text(50)).max(12).default([]),
  tone: z.string().trim().max(200).default(""),
});

// --- Syllabus -------------------------------------------------------------------------------

export const SyllabusLessonSchema = z.object({
  id: KeySchema,
  title: text(300),
  summary: z.string().trim().max(1000).default(""),
  objectives: z.array(text(300)).max(8).default([]),
  durationMinutes: z.number().int().min(1).max(240),
  /** lecture = explained concept, demo = walkthrough, practice = exercise, case = case study */
  kind: z.enum(["lecture", "demo", "practice", "case"]).default("lecture"),
});

export const SyllabusModuleSchema = z.object({
  id: KeySchema,
  title: text(300),
  summary: z.string().trim().max(1000).default(""),
  lessons: z.array(SyllabusLessonSchema).min(1).max(20),
});

export const SyllabusSchema = z.object({
  modules: z.array(SyllabusModuleSchema).min(1).max(20),
  /** Optional capstone/final project description. */
  finalProject: z.string().trim().max(2000).default(""),
});

// --- Lesson content -------------------------------------------------------------------------

export const LessonContentSchema = z.object({
  /** Full lesson body in Markdown (headings, lists, code fences, tables). */
  markdown: text(60000),
  keyPoints: z.array(text(400)).min(1).max(12),
  examples: z
    .array(z.object({ title: text(200), body: text(4000) }))
    .max(10)
    .default([]),
  glossary: z
    .array(z.object({ term: text(120), definition: text(600) }))
    .max(30)
    .default([]),
  summary: text(2000),
  /** Practice activity / homework for the learner. */
  activity: z.string().trim().max(3000).default(""),
  readingMinutes: z.number().int().min(1).max(240),
});

// --- Assessment -----------------------------------------------------------------------------

export const QuizQuestionSchema = z.object({
  id: KeySchema,
  type: z.enum(["mcq", "true_false"]),
  prompt: text(1000),
  /** mcq: 3-5 options; true_false: exactly ["True","False"] in the course language. */
  options: z.array(text(400)).min(2).max(5),
  answerIndex: z.number().int().min(0).max(4),
  explanation: text(1500),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  /** Which lesson objective this question checks (free text). */
  objective: z.string().trim().max(300).default(""),
});

export const QuizSchema = z
  .object({
    title: text(200),
    questions: z.array(QuizQuestionSchema).min(1).max(50),
    passingScore: z.number().int().min(0).max(100).default(70),
  })
  .superRefine((quiz, ctx) => {
    quiz.questions.forEach((q, i) => {
      if (q.answerIndex >= q.options.length) {
        ctx.addIssue({ code: "custom", path: ["questions", i, "answerIndex"], message: "out of range" });
      }
    });
  });

// --- Storyboard (lesson -> video scenes) ----------------------------------------------------

export const SCENE_TYPES = [
  "title", // big title + subtitle, used to open a lesson
  "bullets", // heading + 2-6 bullet points revealed one by one
  "concept", // one key idea: heading + short body + icon
  "diagram", // nodes + edges flow diagram (process, architecture)
  "code", // code snippet with line highlights
  "quote", // quotation / key definition
  "stat", // big number + label (counter animation)
  "comparison", // two columns: left vs right
  "timeline", // ordered steps/events
  "summary", // recap of key points
  "outro", // closing card / call to action
];

export const DiagramSchema = z.object({
  nodes: z.array(z.object({ id: KeySchema, label: text(80) })).min(2).max(8),
  edges: z.array(z.object({ from: KeySchema, to: KeySchema, label: z.string().max(60).default("") })).max(12).default([]),
  layout: z.enum(["horizontal", "vertical", "radial"]).default("horizontal"),
});

export const SceneSchema = z.object({
  id: KeySchema,
  type: z.enum(SCENE_TYPES),
  /** What the voice says during this scene (sent to ElevenLabs). Plain text, no markup. */
  narration: text(2500),
  heading: z.string().trim().max(160).default(""),
  body: z.string().trim().max(600).default(""),
  bullets: z.array(text(160)).max(6).default([]),
  /** comparison: left/right columns */
  left: z.object({ title: text(80), points: z.array(text(140)).max(5) }).optional(),
  right: z.object({ title: text(80), points: z.array(text(140)).max(5) }).optional(),
  /** timeline / summary steps */
  steps: z.array(z.object({ label: text(80), detail: z.string().max(200).default("") })).max(8).default([]),
  diagram: DiagramSchema.optional(),
  code: z.object({ language: z.string().max(30).default("text"), source: text(3000), highlight: z.array(z.number().int().min(1)).max(20).default([]) }).optional(),
  stat: z.object({ value: z.number(), prefix: z.string().max(10).default(""), suffix: z.string().max(10).default(""), label: text(120) }).optional(),
  quote: z.object({ text: text(400), author: z.string().max(120).default("") }).optional(),
  /** lucide-react icon name, e.g. "Lightbulb", "Database". Optional decoration. */
  icon: z.string().max(40).default(""),
  /** Used before narration audio exists; real timing comes from the audio duration. */
  durationHintSec: z.number().min(2).max(120).default(8),
  /** Motion graphics direction. */
  motion: z
    .object({
      enter: z.enum(["fade", "slide-up", "slide-side", "scale", "typewriter", "draw"]).default("fade"),
      emphasis: z.enum(["none", "pulse", "highlight", "zoom"]).default("none"),
      transition: z.enum(["fade", "slide", "wipe", "none"]).default("fade"),
    })
    .default({ enter: "fade", emphasis: "none", transition: "fade" }),
});

export const StoryboardSchema = z.object({
  title: text(200),
  scenes: z.array(SceneSchema).min(2).max(40),
});

// --- Narration (ElevenLabs) -----------------------------------------------------------------

/** Word-level timings derived from ElevenLabs /with-timestamps character alignment. */
export const NarrationAlignmentSchema = z.object({
  words: z
    .array(z.object({ text: z.string(), startMs: z.number().min(0), endMs: z.number().min(0) }))
    .default([]),
});

export const VoiceSettingsSchema = z.object({
  voiceId: z.string().max(64).default(""),
  voiceName: z.string().max(120).default(""),
  modelId: z.string().max(64).default("eleven_multilingual_v2"),
  stability: z.number().min(0).max(1).default(0.5),
  similarityBoost: z.number().min(0).max(1).default(0.75),
  style: z.number().min(0).max(1).default(0),
  speed: z.number().min(0.7).max(1.2).default(1),
});

// --- Project settings -----------------------------------------------------------------------

export const BrandSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9a-f]{6}$/i).default("#1f5c4a"),
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i).default("#e8b04b"),
  backgroundColor: z.string().regex(/^#[0-9a-f]{6}$/i).default("#f6f3ec"),
  textColor: z.string().regex(/^#[0-9a-f]{6}$/i).default("#16201c"),
  logoUrl: z.string().max(2000).default(""),
  academyName: z.string().max(200).default(""),
  fontFamily: z.string().max(100).default(""),
});

export const ProjectSettingsSchema = z.object({
  voice: VoiceSettingsSchema.prefault({}),
  brand: BrandSchema.prefault({}),
  video: z
    .object({
      width: z.number().int().default(1920),
      height: z.number().int().default(1080),
      fps: z.number().int().min(24).max(60).default(30),
      captions: z.boolean().default(true),
      backgroundMusic: z.boolean().default(false),
    })
    .prefault({}),
  // Intake answers that have no column (target length the instructor asked for).
  intake: z
    .object({ targetHours: z.number().min(0.5).max(100).optional() })
    .prefault({}),
  /**
   * Where the linked course came from: "existing" = the instructor picked one of their courses,
   * "new" = quick-created from the Studio hub. Either way the course is the instructor's own:
   * publishing adds lessons to it and never rewrites its title or description.
   * Absent on older projects (their course is created from the brief on first publish).
   */
  origin: z.object({ kind: z.enum(["existing", "new"]) }).optional(),
});

// --- Remotion input -------------------------------------------------------------------------

/** One scene ready to render: the storyboard scene + its narration audio and exact length. */
export const RenderSceneSchema = SceneSchema.extend({
  /** URL the renderer/player can fetch (signed URL, or empty for silent preview). */
  audioUrl: z.string().default(""),
  durationInFrames: z.number().int().min(1),
  words: NarrationAlignmentSchema.shape.words,
});

/** Props of the Remotion composition "LessonVideo" (src/studio-video). */
export const VideoPropsSchema = z.object({
  title: z.string().max(200),
  language: z.enum(LANGUAGES),
  direction: z.enum(["ltr", "rtl"]),
  brand: BrandSchema,
  fps: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
  captions: z.boolean().default(true),
  /** Frames of overlap between consecutive scenes for transitions. */
  transitionFrames: z.number().int().min(0).max(30).default(12),
  scenes: z.array(RenderSceneSchema).min(1),
});

/** Parse settings with all defaults filled in. */
export function readSettings(raw) {
  const parsed = ProjectSettingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : ProjectSettingsSchema.parse({});
}
