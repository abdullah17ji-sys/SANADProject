import { z } from "zod";
import { writingStyleRules } from "@/lib/studio/style-guide";

/**
 * Prompt construction for lesson content (writer role). Pure functions: no I/O, easy to test.
 *
 * The model gets (1) task instructions that fix the pedagogy, structure, language and format,
 * and (2) a JSON-ish context block with the course brief, the module, the lesson's syllabus
 * entry and its neighbours, so consecutive lessons build on each other without repeating.
 */

/** A targeted rewrite request from the instructor ("simpler", "add an example about X"...). */
export const InstructionSchema = z.string().trim().max(1000);

const LANGUAGE_NAMES = { ar: "Arabic", en: "English" };

const LEVEL_GUIDANCE = {
  beginner:
    "The learner is a beginner: assume no prior knowledge beyond the stated prerequisites, " +
    "define every new term the first time it appears, use everyday analogies, small steps and " +
    "short paragraphs, and prefer concrete examples before abstractions.",
  intermediate:
    "The learner is intermediate: knows the fundamentals, so skip basic definitions (one short " +
    "reminder at most), focus on how and why, trade-offs, realistic scenarios and best practices.",
  advanced:
    "The learner is advanced: be precise and dense, go into edge cases, internals, performance " +
    "and design trade-offs, compare alternatives, and cite established practice. No hand-holding.",
};

const KIND_GUIDANCE = {
  lecture:
    "Lesson type: concept lecture. Build understanding: motivate the concept, explain it in " +
    "layers (intuition -> precise explanation -> worked example), then show where it is used.",
  demo:
    "Lesson type: guided demo / walkthrough. Structure the core as numbered steps the learner " +
    "can follow, showing the exact inputs/commands/code and the expected result of each step, " +
    "with checkpoints (\"you should now see ...\").",
  practice:
    "Lesson type: hands-on practice. Keep explanation brief; centre the lesson on exercises of " +
    "rising difficulty with hints, then fully worked solutions in a separate section, and a " +
    "self-check list.",
  case:
    "Lesson type: case study. Present a realistic scenario (context, constraints, data), walk " +
    "through the analysis and decisions, show the outcome, and extract transferable lessons.",
};

/** Lesson-specific language rules, on top of the shared style guide (writingStyleRules). */
const LANGUAGE_RULES = {
  ar:
    "Write every learner-facing string (markdown, keyPoints, examples, glossary definitions, " +
    "summary, activity) in Modern Standard Arabic, right-to-left friendly, with Arabic " +
    "punctuation (، ؛ ؟) in Arabic sentences. Headings are Arabic; a heading may contain an " +
    "English technical term (e.g. \"## كيف يعمل middleware في Express\"). Write the way an " +
    "experienced Saudi engineer explains to a colleague: natural Arabic sentence order, no " +
    "literal renderings of English idioms (\"في نهاية اليوم\"، \"يلعب دوراً\" used as filler), " +
    "no passive chains copied from English. Before finishing, re-read every sentence that mixes " +
    "Arabic and English: the English term is in Latin letters, separated by spaces, with no " +
    "Arabic prefix glued to it, and the same term is spelled the same way everywhere.",
  en:
    "Write every learner-facing string in plain, friendly, precise English. Prefer active voice " +
    "and short sentences; address the learner as \"you\".",
};

/** Target body length in words for a lesson of `minutes` (video + reading time budget). */
export function targetWords(minutes) {
  const m = Number.isFinite(minutes) ? minutes : 10;
  return Math.min(3500, Math.max(700, Math.round(m * 110 / 50) * 50));
}

/**
 * The lesson before and after `lessonKey` in syllabus order (across module boundaries).
 * @returns {{ previous: object | null, next: object | null, index: number, total: number }}
 */
export function lessonNeighbours(syllabus, lessonKey) {
  const flat = [];
  for (const mod of syllabus?.modules ?? []) {
    for (const lesson of mod.lessons ?? []) flat.push({ module: mod, lesson });
  }
  const index = flat.findIndex((x) => x.lesson.id === lessonKey);
  const pick = (x) =>
    x
      ? {
          moduleTitle: x.module.title,
          title: x.lesson.title,
          summary: x.lesson.summary ?? "",
          objectives: x.lesson.objectives ?? [],
        }
      : null;
  return {
    previous: index > 0 ? pick(flat[index - 1]) : null,
    next: index >= 0 && index < flat.length - 1 ? pick(flat[index + 1]) : null,
    index,
    total: flat.length,
  };
}

/** Localised names of the fixed sections, so every lesson uses the same headings. */
const SECTION_NAMES = {
  ar: { objectives: "ماذا ستتعلّم في هذا الدرس", mistakes: "أخطاء شائعة", recap: "الخلاصة" },
  en: { objectives: "What you will learn", mistakes: "Common mistakes", recap: "Recap" },
};

/**
 * Task instructions (system side) for one lesson.
 * @param {{ language: "ar" | "en", level: string, kind: string, minutes: number, rewrite: boolean }} p
 */
export function lessonInstructions({ language, level, kind, minutes, rewrite }) {
  const lang = LANGUAGE_NAMES[language] ? language : "en";
  const words = targetWords(minutes);
  const names = SECTION_NAMES[lang];
  const conceptSections = Math.max(2, Math.min(5, Math.round(words / 500)));
  return [
    "TASK: Write the complete learning content of ONE lesson of an online course, as an " +
      "expert instructional designer and senior practitioner of the subject. The learner studies " +
      "alone, so the text must actually teach — explain why and how, not just list topics.",
    `COURSE LANGUAGE: ${LANGUAGE_NAMES[lang]}. ${LANGUAGE_RULES[lang]}`,
    `WRITING STYLE (mandatory, applies to every field):\n${writingStyleRules(lang)}`,
    LEVEL_GUIDANCE[level] ?? LEVEL_GUIDANCE.beginner,
    KIND_GUIDANCE[kind] ?? KIND_GUIDANCE.lecture,
    "PEDAGOGY: Every lesson objective must be explicitly taught and then practised — for each " +
      "objective a learner must be able to point at the explanation and the example that teach " +
      "it. Use the explain -> example -> check rhythm. Be factually accurate and current; if " +
      "something depends on a version, platform or context, say so. No filler, no motivational " +
      "fluff, no meta-commentary (about being an AI, or \"in this lesson we will talk about\" " +
      "beyond the objectives list), no placeholders like \"[insert]\".",
    "TIE IT TO THIS COURSE: Examples, code, data and scenarios must come from the course's own " +
      "context (the COURSE brief, its outcomes and the instructor's idea in the prompt). If the " +
      "course builds a project (an app, an API, a dataset, a report...), use THAT project's " +
      "names, entities and files as the running example and advance it by this lesson's step. " +
      "Never fall back to foo/bar, \"Hello World\" or unrelated toy domains when the course has " +
      "its own. Keep names consistent with earlier lessons.",
    "CONTINUITY: You are given the module's lesson list and the previous and next lessons. " +
      "Connect to what the learner already saw in one or two sentences (do not re-teach it) and " +
      "do NOT cover topics that belong to the next or other listed lessons — at most a one-line " +
      "teaser at the end. Stay inside this lesson's scope and objectives.",
    "`markdown` FIELD — the full lesson body in GitHub-flavoured Markdown, about " +
      `${words} words (±15%; this fits the lesson's planned duration — do not pad, do not stop ` +
      "short), in this order:\n" +
      "  1. Hook (no heading): 2-4 sentences — a concrete problem, scenario or question from the " +
      "course project that shows why this lesson matters.\n" +
      `  2. \`## ${names.objectives}\`: 2-5 bullets, each a measurable "you will be able to..." ` +
      "outcome mirroring the lesson objectives.\n" +
      `  3. About ${conceptSections} concept sections with \`##\` headings (\`###\` for ` +
      "sub-sections). Each one: intuition first, then the precise explanation, then a concrete " +
      "illustration (snippet, table, numbers or a step list). Never use `#` (the page already " +
      "shows the lesson title) and do not repeat the lesson title.\n" +
      "  4. At least one fully worked example (its own `##` section or inside a concept " +
      "section) tied to the course project, step by step: starting point, each step with what it " +
      "does and why, and the final result or expected output.\n" +
      `  5. \`## ${names.mistakes}\`: 3-5 typical errors, each with the symptom, the cause and ` +
      "the fix (for code, show the wrong and the corrected version).\n" +
      `  6. \`## ${names.recap}\`: 3-5 short bullets, then — if there is a next lesson — one ` +
      "sentence leading into it.\n" +
      "  Formatting: **bold** only for key terms on first use; numbered lists for steps, bullets " +
      "for unordered points; `>` blockquotes for a tip, warning or definition (sparingly); a " +
      "Markdown table when comparing options or properties; inline code for identifiers, file " +
      "names and commands. Paragraphs of 2-5 sentences. Allowed syntax: headings, paragraphs, " +
      "lists, bold, italic, inline code, code fences, tables, blockquotes, links. No raw HTML, no " +
      "images, no emojis, no footnotes.",
    "CODE (only when the subject involves code, commands, queries or config): every block is a " +
      "fenced block with a language tag (```js, ```python, ```bash, ```sql, ```json...). Code " +
      "must be correct and runnable as shown (include the imports/setup it needs, or say exactly " +
      "which earlier file it extends), use current stable APIs and realistic names from the " +
      "course project, with no \"...\" hiding required logic. Keep each block focused (ideally " +
      "under ~30 lines); split long programs into steps. After each block, explain the important " +
      "lines and show the expected output or behaviour when useful. Identifiers, strings in code " +
      "and commands stay in English; short code comments may be in the course language. If the " +
      "subject has no code, use tables, numbers and concrete cases instead — never invent code " +
      "for a non-technical topic.",
    "OTHER FIELDS:\n" +
      "  - keyPoints: 4-8 takeaways, one sentence each, specific and actionable (a learner who " +
      "re-reads only these remembers the essentials); not a copy of the headings.\n" +
      "  - examples: 1-3 extra worked examples or real-world applications ({title, body}; body in " +
      "Markdown, may contain a tagged code fence) that COMPLEMENT the body — a different case, " +
      "variation or edge case, never a copy of the worked example.\n" +
      "  - glossary: the 3-10 most important terms introduced in this lesson ({term, definition}), " +
      "each definition one or two sentences in the course language, explaining the term in this " +
      "course's context. " +
      (lang === "ar"
        ? "For technical terms, `term` is the English term in Latin script exactly as developers " +
          "write it (e.g. \"middleware\", \"JWT\"), optionally followed by a common Arabic " +
          "equivalent in parentheses — never a transliteration; the definition is in Arabic.\n"
        : "Write each term exactly as practitioners write it.\n") +
      "  - summary: 2-4 plain-text sentences (no Markdown) on what the lesson teaches and what " +
      "the learner can now do (used in listings and the video outro).\n" +
      "  - activity: one practical task the learner can do alone in 10-30 minutes that advances " +
      "the course project: the goal, numbered steps, the deliverable, and 2-4 success criteria as " +
      "a checklist (Markdown allowed). Do not include the solution.\n" +
      "  - readingMinutes: estimated reading time of the markdown in minutes (integer).",
    rewrite
      ? "REWRITE MODE: The current version of the lesson is provided. Apply the instructor's " +
        "request precisely, keep everything that is good and not affected by the request, fix any " +
        "style-rule violations you notice, and return the COMPLETE updated lesson in every field " +
        "(not a diff)."
      : "",
    "OUTPUT FORMAT: Return only the JSON object. Inside JSON strings a line break is the " +
      "standard JSON escape — ONE backslash followed by n — so the decoded Markdown contains real " +
      "line breaks. Never double-escape it (no \\\\n), never write backslash-n as visible text, " +
      "and never put the whole lesson on one line. Leave a blank line between paragraphs, " +
      "headings, lists, tables and code fences; put each list item, table row and code line on " +
      "its own line. Escape double quotes inside strings as \\\".",
    "FINAL CHECK before answering: every objective covered; examples and activity use the course " +
      "project; code blocks tagged and correct; length near the target; technical terms neither " +
      "transliterated nor translated, and no Arabic letter glued to a Latin word; Markdown has " +
      "real line breaks.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const clip = (value, max) => {
  const s = String(value ?? "");
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

/**
 * The user-side prompt: all the context of the lesson.
 * @param {{
 *   project: { title: string, idea: string, language: string, level: string, audience: string, brief: object | null },
 *   module: { id: string, title: string, summary?: string, lessons: Array<object> },
 *   entry: { id: string, title: string, summary?: string, objectives?: string[], durationMinutes: number, kind?: string },
 *   neighbours: ReturnType<typeof lessonNeighbours>,
 *   instruction?: string,
 *   current?: object | null,
 * }} input
 */
export function lessonPrompt({ project, module, entry, neighbours, instruction = "", current = null }) {
  const brief = project.brief ?? null;
  const course = {
    title: brief?.title || project.title || clip(project.idea, 200),
    description: brief?.description ? clip(brief.description, 1500) : clip(project.idea, 1500),
    audience: brief?.audience || project.audience || "",
    level: brief?.level || project.level,
    language: project.language,
    prerequisites: brief?.prerequisites ?? [],
    outcomes: brief?.outcomes ?? [],
    tone: brief?.tone ?? "",
    category: brief?.category ?? "",
    tags: brief?.tags ?? [],
  };
  // The instructor's own words usually name the project/domain the examples should use; the
  // brief is a polished summary that can drop those specifics.
  const idea = brief && project.idea ? clip(project.idea, 1200) : "";
  const position = neighbours.index >= 0 ? `${neighbours.index + 1} of ${neighbours.total}` : "";
  const sections = [
    `COURSE:\n${JSON.stringify(course, null, 2)}`,
    idea
      ? `INSTRUCTOR'S ORIGINAL IDEA (use its project, domain and names for the running example):\n${idea}`
      : "",
    `MODULE: ${module.title}${module.summary ? `\nModule summary: ${module.summary}` : ""}\n` +
      `Lessons in this module: ${module.lessons.map((l) => l.title).join(" | ")}`,
    `THIS LESSON${position ? ` (lesson ${position} of the course)` : ""}:\n` +
      JSON.stringify(
        {
          title: entry.title,
          summary: entry.summary ?? "",
          objectives: entry.objectives ?? [],
          kind: entry.kind ?? "lecture",
          durationMinutes: entry.durationMinutes,
        },
        null,
        2,
      ),
    `PREVIOUS LESSON: ${neighbours.previous ? JSON.stringify(neighbours.previous) : "none — this is the first lesson of the course."}`,
    `NEXT LESSON: ${neighbours.next ? JSON.stringify(neighbours.next) : "none — this is the last lesson of the course; close the course well."}`,
  ];
  if (current?.markdown) {
    sections.push(
      `CURRENT VERSION OF THIS LESSON (to revise):\n${JSON.stringify({
        markdown: clip(current.markdown, 24000),
        keyPoints: current.keyPoints ?? [],
        examples: (current.examples ?? []).map((e) => ({ title: e.title, body: clip(e.body, 1500) })),
        glossary: current.glossary ?? [],
        summary: current.summary ?? "",
        activity: current.activity ?? "",
      })}`,
    );
  }
  if (instruction) {
    sections.push(`INSTRUCTOR'S REQUEST (highest priority): ${instruction}`);
  }
  return sections.filter(Boolean).join("\n\n");
}
