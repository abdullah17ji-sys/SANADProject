import { z } from "zod";
import { MCQ_MAX_OPTIONS, isCatchAllOption } from "@/lib/studio/assessments/quiz-utils";
import { writingStyleRules } from "@/lib/studio/style-guide";

/**
 * What the models are asked to return for assessments, and the prompts that ask for it.
 * Pure (no I/O) so it can be unit-tested; used by ./service.js.
 *
 * The model returns "draft" questions: MCQs with exactly 4 options and the correct one usually
 * written first, true/false as a boolean, and the objective / outcome as an index into the list
 * we gave it. Code then assigns ids, localizes True/False, resolves objectives and shuffles the
 * options deterministically (quiz-utils.finalizeQuestions), so answer positions never depend on
 * the model's habits.
 */

export const LESSON_QUIZ_MIN = 5;
export const LESSON_QUIZ_MAX = 8;
export const FINAL_EXAM_MIN = 15;
export const FINAL_EXAM_MAX = 25;

const txt = (max) => z.string().trim().min(1).max(max);

const common = {
  prompt: txt(1000),
  explanation: txt(1500),
  difficulty: z.enum(["easy", "medium", "hard"]),
};

const McqDraft = z.object({
  type: z.literal("mcq"),
  ...common,
  options: z.array(txt(400)).length(4),
  answerIndex: z.number().int().min(0).max(3),
});

const TrueFalseDraft = z.object({
  type: z.literal("true_false"),
  ...common,
  /** Is the statement in `prompt` true? */
  answer: z.boolean(),
});

/** Checks shared by both assessment kinds; returns nothing, reports issues on ctx. */
function checkQuestions(questions, ctx, { objectiveCount, objectiveKey }) {
  const seenPrompts = new Set();
  questions.forEach((q, i) => {
    const at = (field) => ["questions", i, ...(field ? [field] : [])];
    const key = q.prompt.trim().toLowerCase();
    if (seenPrompts.has(key)) ctx.addIssue({ code: "custom", path: at("prompt"), message: "duplicate question" });
    seenPrompts.add(key);
    if (objectiveCount > 0 && !(q[objectiveKey] >= 0 && q[objectiveKey] < objectiveCount)) {
      ctx.addIssue({
        code: "custom",
        path: at(objectiveKey),
        message: `must be an index between 0 and ${objectiveCount - 1}`,
      });
    }
    if (q.type !== "mcq") return;
    const normalized = q.options.map((o) => o.trim().toLowerCase());
    if (new Set(normalized).size !== normalized.length) {
      ctx.addIssue({ code: "custom", path: at("options"), message: "options must be distinct" });
    }
    q.options.forEach((o, j) => {
      if (isCatchAllOption(o)) {
        ctx.addIssue({
          code: "custom",
          path: [...at("options"), j],
          message: 'no "all/none of the above" style options — write a real distractor',
        });
      }
    });
  });
  const types = new Set(questions.map((q) => q.type));
  if (!types.has("mcq")) ctx.addIssue({ code: "custom", path: ["questions"], message: "include multiple-choice questions" });
  if (!types.has("true_false")) ctx.addIssue({ code: "custom", path: ["questions"], message: "include at least one true_false question" });
  const tf = questions.filter((q) => q.type === "true_false").length;
  if (tf > Math.ceil(questions.length / 2)) {
    ctx.addIssue({ code: "custom", path: ["questions"], message: "at most half of the questions may be true_false" });
  }
}

/** Model output schema for a lesson quiz. */
export function lessonQuizDraftSchema({ objectiveCount }) {
  const objectiveIndex = z.number().int().min(0);
  const Question = z.discriminatedUnion("type", [
    McqDraft.extend({ objectiveIndex }),
    TrueFalseDraft.extend({ objectiveIndex }),
  ]);
  return z
    .object({
      title: txt(200),
      questions: z.array(Question).min(LESSON_QUIZ_MIN).max(LESSON_QUIZ_MAX),
    })
    .superRefine((quiz, ctx) => {
      checkQuestions(quiz.questions, ctx, { objectiveCount, objectiveKey: "objectiveIndex" });
      if (objectiveCount > 1) {
        const covered = new Set(quiz.questions.map((q) => q.objectiveIndex));
        const needed = Math.min(objectiveCount, quiz.questions.length);
        if (covered.size < needed) {
          ctx.addIssue({
            code: "custom",
            path: ["questions"],
            message: `cover every objective: only ${covered.size} of ${objectiveCount} are used`,
          });
        }
      }
    });
}

/** Model output schema for the final exam. */
export function finalExamDraftSchema({ moduleIds, outcomeCount }) {
  const extra = {
    moduleId: z.enum(moduleIds.length ? moduleIds : ["m1"]),
    outcomeIndex: z.number().int().min(0),
  };
  const Question = z.discriminatedUnion("type", [McqDraft.extend(extra), TrueFalseDraft.extend(extra)]);
  return z
    .object({
      title: txt(200),
      questions: z.array(Question).min(FINAL_EXAM_MIN).max(FINAL_EXAM_MAX),
    })
    .superRefine((exam, ctx) => {
      checkQuestions(exam.questions, ctx, { objectiveCount: outcomeCount, objectiveKey: "outcomeIndex" });
      const covered = new Set(exam.questions.map((q) => q.moduleId));
      const missing = moduleIds.filter((id) => !covered.has(id));
      if (missing.length) {
        ctx.addIssue({
          code: "custom",
          path: ["questions"],
          message: `every module needs questions; missing: ${missing.join(", ")}`,
        });
      }
      const levels = new Set(exam.questions.map((q) => q.difficulty));
      if (levels.size < 3) {
        ctx.addIssue({ code: "custom", path: ["questions"], message: "use easy, medium and hard questions" });
      }
    });
}

// --- Prompts --------------------------------------------------------------------------------

const LANGUAGE_NAME = { ar: "Arabic (Modern Standard Arabic)", en: "English" };

/**
 * Output-language block: which language every learner-facing field is written in, plus the
 * shared course style guide (technical terms stay in English, code never translated, ...).
 */
function languageRule(language) {
  const head =
    language === "ar"
      ? `Write EVERY learner-facing field (title, prompt, options, explanation) in Modern Standard Arabic. These instructions are in English; your output must not be. JSON keys and enum values ("mcq", "true_false", "easy", ...) stay exactly as specified.
Arabic question style: natural exam Arabic ("أيّ مما يلي...", "ماذا يحدث عند...", "ما النتيجة المتوقعة...", "ما أنسب طريقة..."), not translated English. Technical terms, code, commands and identifiers stay in English (Latin script) inside the Arabic sentence, e.g. "ما الذي يفعله الـ middleware عند استدعاء \`next()\`؟".`
      : `Write EVERY learner-facing field (title, prompt, options, explanation) in plain, precise English. JSON keys and enum values stay exactly as specified.`;
  return `${head}\n\nCourse style guide:\n${writingStyleRules(language)}`;
}

/** Rules every generated question must follow (lesson quizzes and the final exam). */
function itemWritingRules(language) {
  const ar = language === "ar";
  return `Item-writing rules (follow ALL of them):

WHAT TO TEST
- Each question checks ONE important idea that the provided material actually teaches. Ground every question, every correct answer and every explanation strictly in that material; never rely on outside facts, version-specific trivia, or details the material does not state.
- Test understanding and application, not memorisation of wording: short scenarios, "what happens if...", predicting the output/result, choosing the right approach for a situation, spotting the bug or misconfiguration, picking the best next step, comparing two concepts the lesson contrasts.
- Do NOT test: exact phrasing or sentence recall from the text, names of sections, trivial numbers/dates, or "which word did the lesson use".
- Questions must be answerable by a learner who understood the material, without seeing it again — the stem is fully self-contained (give the needed context, code or scenario inside it).

STEMS
- Clear, direct and positively phrased; one question per stem. No negative-trick questions ("which is NOT...", "all EXCEPT...", double negatives). If a negative is truly unavoidable, it must be explicit and emphasised.
- Grammar must not give the answer away: the stem must fit every option grammatically (number, gender, definiteness${ar ? " — e.g. do not end an Arabic stem with a form that only one option agrees with" : ", a/an"}).
- Code, commands, file names, identifiers, HTTP methods/status codes and short snippets go in backticks: \`npm install\`, \`res.status(404)\`, \`useEffect\`. Keep snippets short (1-6 lines) and use them only when they are the point of the question. Code is never translated.

MULTIPLE CHOICE ("mcq")
- Exactly 4 options and exactly ONE unambiguously correct option; an expert must agree no distractor is defensible.
- Write the correct option FIRST (answerIndex 0). Software shuffles the options and balances the correct position afterwards, so never rely on order and never refer to letters/positions ("A", "the first option", "الخيار الأول").
- Distractors come from REAL misconceptions and typical learner mistakes about this exact topic (confusing two related concepts, an off-by-one step, the right idea in the wrong place, a partially true statement, a common beginner bug). Each must look attractive to someone who half-understood the lesson. No joke, absurd, or obviously-off-topic options.
- All 4 options are parallel: same type of answer, same grammatical form, similar length (the correct one must NOT be noticeably longer, more detailed, more hedged or more precise), similar technical level.
- No "all of the above", "none of the above", "both A and B" or equivalents (${ar ? "كل ما سبق، جميع ما سبق، لا شيء مما سبق، ليس أيًّا مما سبق" : "or any variant"}). No absolute words ("always"/"never"${ar ? "/دائمًا/أبدًا" : ""}) used only in distractors. The correct option must not be the only one that repeats key words from the stem.
- Options are distinct from each other and do not overlap (one option must not be a subset of another).

TRUE/FALSE ("true_false")
- "prompt" is ONE declarative statement (not a question) about a single idea, unambiguously true or false according to the material; "answer" is the boolean. Do not write "True/False"${ar ? " or \"صح/خطأ\"" : ""} anywhere — the options are added by software in the course language.
- A false statement is a realistic misconception stated plainly (e.g. swapping cause and effect, attributing a behaviour to the wrong concept), NOT a true sentence with "not" inserted. Mix true and false answers within the set.
- Avoid absolute words and vague qualifiers that make the answer guessable.

EXPLANATION (shown to the learner after answering)
- 2-3 sentences in the course language that teach: why the correct answer is right (tie it to the concept), THEN why the most tempting wrong option (or, for true/false, the opposite belief) is wrong. Do not just restate the answer; do not mention option letters or positions.

DIFFICULTY ("difficulty")
- easy = recognising/explaining a core concept in a simple case; medium = applying it to a concrete scenario or code; hard = analysing, debugging, comparing approaches, or combining two ideas in a multi-step situation. Label honestly.

SET QUALITY
- No duplicate or near-duplicate questions; questions do not overlap and one question must not reveal another's answer.
- Spread questions across the material instead of clustering on the first section.`;
}

function clip(value, max) {
  const s = String(value ?? "").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Instructions + prompt for one lesson's quiz.
 * @param {{ language: string, level: string, audience?: string, courseTitle: string,
 *   moduleTitle?: string, lessonTitle: string, objectives: string[],
 *   content: import("zod").infer<typeof import("@/lib/studio/schemas").LessonContentSchema> }} input
 */
export function lessonQuizRequest({ language, level, audience, courseTitle, moduleTitle, lessonTitle, objectives, content }) {
  const quizWord = language === "ar" ? `"اختبار: " + lesson title` : `lesson title + " quiz"`;
  const instructions = `You are an experienced assessment designer writing the end-of-lesson quiz for an online technical course lesson. The quiz checks that the learner understood and can apply THIS lesson — it is a learning check, not a trick test.

Course language: ${LANGUAGE_NAME[language] ?? "English"}.
${languageRule(language)}

Learner level: ${level}${audience ? ` (${audience})` : ""}. Pitch vocabulary, scenarios and difficulty at a ${level} learner.

Produce ${LESSON_QUIZ_MIN}-${LESSON_QUIZ_MAX} questions (aim for 6-7):
- Mostly "mcq"; include 1-3 "true_false" (never more than half).
- Difficulty mix: at least one easy, mostly medium, at least one hard (roughly 1-2 easy, 3-4 medium, 1-2 hard).
- "objectiveIndex" is the 0-based index of the lesson objective the question checks${objectives.length > 1 ? "; cover EVERY objective at least once, and give more questions to the objectives the lesson spends more time on" : ""}. Pick the objective the question genuinely measures.
- Source of truth: ONLY the lesson material in the prompt (objectives, key points, summary, glossary, worked examples, and the text inside <lesson_content>). If something is not taught there, do not ask about it. Prefer the lesson's own examples, code and scenarios as the basis for application questions (changing the details so the answer is not a copy of the text).
- "title": a short quiz title in the course language (e.g. ${quizWord}).

${itemWritingRules(language)}

Before answering, silently check each question: grounded in the lesson? one clearly correct answer? distractors plausible and similar in length? no grammatical or length giveaway? explanation covers the right answer AND the tempting wrong one? Fix any that fail.`;

  const material = [
    `Course: ${courseTitle}`,
    moduleTitle ? `Module: ${moduleTitle}` : "",
    `Lesson: ${lessonTitle}`,
    "",
    "Lesson objectives (objectiveIndex: text):",
    ...(objectives.length ? objectives.map((o, i) => `${i}: ${o}`) : ["0: Understand the key points of this lesson"]),
    "",
    "Key points:",
    ...content.keyPoints.map((k) => `- ${k}`),
    "",
    `Summary: ${content.summary}`,
    content.glossary?.length ? `\nGlossary:\n${content.glossary.map((g) => `- ${g.term}: ${g.definition}`).join("\n")}` : "",
    content.examples?.length ? `\nWorked examples:\n${content.examples.map((e) => `- ${e.title}: ${clip(e.body, 600)}`).join("\n")}` : "",
    "",
    "<lesson_content>",
    clip(content.markdown, 24_000),
    "</lesson_content>",
  ].join("\n");

  return { instructions, prompt: material };
}

/**
 * Instructions + prompt for the course final exam.
 * @param {{ language: string, level: string, audience?: string, courseTitle: string,
 *   outcomes: string[], modules: Array<{ id: string, title: string, summary?: string,
 *   lessons: Array<{ title: string, objectives?: string[], summary?: string, keyPoints?: string[],
 *     quizQuestions?: string[] }> }> }} input  quizQuestions (optional): the lesson quiz's prompts,
 *   listed so the exam does not repeat them.
 */
export function finalExamRequest({ language, level, audience, courseTitle, outcomes, modules }) {
  const target = Math.min(FINAL_EXAM_MAX, Math.max(FINAL_EXAM_MIN, modules.length * 4 + 4));
  const quota = moduleQuotas(modules, target);
  const examWord = language === "ar" ? `"الاختبار النهائي: " + course title` : `"Final exam: " + course title`;
  const instructions = `You are an experienced assessment designer writing the comprehensive final exam of an online technical course. The exam certifies the course learning outcomes: it checks that the learner can understand, apply and connect what the whole course taught.

Course language: ${LANGUAGE_NAME[language] ?? "English"}.
${languageRule(language)}

Learner level: ${level}${audience ? ` (${audience})` : ""}.

Produce ${FINAL_EXAM_MIN}-${FINAL_EXAM_MAX} questions (aim for about ${target}):
- Cover EVERY module in proportion to its size: follow the "target questions" given for each module in the prompt (±1). "moduleId" is the module the question mainly draws on (use the ids given exactly). Within a module, spread questions across its lessons — do not ask several questions about one lesson while skipping others.
- "outcomeIndex" is the 0-based index of the course learning outcome the question measures; together the questions must measure ALL outcomes.
- Mostly "mcq"; about 20-30% "true_false".
- Difficulty mix: about 25% easy, 50% medium, 25% hard, with every level present. Hard questions combine ideas across lessons or modules (integration scenarios, troubleshooting a realistic situation, choosing between approaches the course compared).
- Source of truth: ONLY the course material in the prompt (outcomes, module summaries, lesson objectives, summaries and key points). Do not test anything the course did not teach.
- This is NOT a repeat of the lesson quizzes: write NEW questions with new scenarios and wording. Never reuse a lesson-quiz question verbatim or with trivial rewording${modules.some((m) => m.lessons.some((l) => l.quizQuestions?.length)) ? ' (the lesson-quiz questions are listed under "Already asked in the lesson quiz" — do not repeat or paraphrase them)' : ""}. Favour application and integration over recall.
- Order questions by module, in course order.
- "title": a short exam title in the course language (e.g. ${examWord}).

${itemWritingRules(language)}

Before answering, silently check the whole exam: every module at its target count? every outcome measured? difficulty mix right? each question has exactly one defensible answer, plausible similar-length distractors, no giveaways, and an explanation covering the right answer AND the tempting wrong one? Fix anything that fails.`;

  // Keep the prompt bounded even for very large courses.
  const perLessonBudget = Math.max(300, Math.floor(36_000 / Math.max(1, modules.reduce((n, m) => n + m.lessons.length, 0))));
  const lines = [`Course: ${courseTitle}`, "", "Course learning outcomes (outcomeIndex: text):"];
  (outcomes.length ? outcomes : ["Master the content of the course"]).forEach((o, i) => lines.push(`${i}: ${o}`));
  lines.push("", "Modules:");
  modules.forEach((mod, mi) => {
    lines.push("", `## [${mod.id}] ${mod.title}`, `(moduleId: "${mod.id}"; ${mod.lessons.length} lesson(s); target questions: ${quota[mi]})`);
    if (mod.summary) lines.push(clip(mod.summary, 400));
    for (const lesson of mod.lessons) {
      const parts = [`### ${lesson.title}`];
      if (lesson.objectives?.length) parts.push(`Objectives: ${lesson.objectives.join("; ")}`);
      if (lesson.summary) parts.push(`Summary: ${lesson.summary}`);
      if (lesson.keyPoints?.length) parts.push(`Key points:\n${lesson.keyPoints.map((k) => `- ${k}`).join("\n")}`);
      lines.push(clip(parts.join("\n"), perLessonBudget));
      if (lesson.quizQuestions?.length) {
        const asked = lesson.quizQuestions.map((q) => `- ${clip(q, 200)}`).join("\n");
        lines.push(clip(`Already asked in the lesson quiz (do not repeat):\n${asked}`, 1_200));
      }
    }
  });
  return { instructions, prompt: lines.join("\n"), target };
}

/**
 * How many exam questions each module should get: proportional to its lesson count
 * (largest-remainder rounding), at least 1 per module (2 when the target allows it).
 * @param {Array<{ lessons: unknown[] }>} modules
 * @param {number} target
 * @returns {number[]}
 */
function moduleQuotas(modules, target) {
  if (!modules.length) return [];
  const floor = target >= modules.length * 2 ? 2 : 1;
  const weights = modules.map((m) => Math.max(1, m.lessons.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const spare = Math.max(0, target - floor * modules.length);
  const raw = weights.map((w) => (spare * w) / totalWeight);
  const quota = raw.map((r) => floor + Math.floor(r));
  let left = target - quota.reduce((a, b) => a + b, 0);
  const byRemainder = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < byRemainder.length; k++, left--) quota[byRemainder[k][1]]++;
  return quota;
}
