/**
 * AI Studio writing & speaking style guide, shared by every generation prompt (brief, syllabus,
 * lessons, quizzes, storyboard, narration) so the whole course reads as one voice.
 * Pure strings; safe anywhere.
 *
 * The rules that matter most for Arabic courses:
 *  - Technical terms stay in English (Latin script) — "REST API", "middleware", "JWT", "npm",
 *    function names, commands, HTTP verbs/status codes, library names. Never transliterate them
 *    into Arabic letters ("ميدل وير") and never invent a literal translation nobody uses.
 *  - On first use, a widely used Arabic equivalent may follow in parentheses when one exists:
 *    "الوسيط (middleware)". After that keep ONE form consistently.
 *  - Code, file paths, commands, JSON, and identifiers are never translated.
 *  - Modern Standard Arabic, clear and warm, addressed to the learner ("ستتعلّم", "لاحظ أن...");
 *    no machine-translation phrasing, no word-for-word calques of English idioms.
 *  - Narration is for the ear: short sentences, numbers and symbols written the way they are
 *    spoken, acronyms the way an Arab engineer says them.
 */

/** Terms that are kept in English in Arabic courses (examples, not an exhaustive list). */
export const KEEP_IN_ENGLISH = [
  "API", "REST", "HTTP", "HTTPS", "JSON", "URL", "JWT", "OAuth", "CRUD", "SQL", "ORM",
  "middleware", "endpoint", "route", "controller", "schema", "migration", "query",
  "token", "hash", "cache", "frontend", "backend", "framework", "library", "package",
  "deploy", "Docker", "CI/CD", "Git", "commit", "branch", "pull request",
  "Node.js", "Express", "PostgreSQL", "npm", "React", "Next.js", "Python",
  "GET", "POST", "PUT", "PATCH", "DELETE", "200 OK", "404", "500",
];

/**
 * Rules for written content (brief, syllabus, lessons, quizzes, on-screen scene text).
 * @param {"ar" | "en"} language
 */
export function writingStyleRules(language) {
  if (language !== "ar") {
    return [
      "Write in clear, natural English for the stated audience. Plain words, active voice, short paragraphs.",
      "Keep technical terms, code, commands and identifiers exactly as developers write them.",
      "Be concrete: prefer a real example over an abstract statement. No filler, no hype.",
    ].join("\n");
  }
  return [
    "LANGUAGE: Modern Standard Arabic (فصحى معاصرة) — clear, warm, addressed directly to the learner, as a skilled Saudi instructor would write. Never machine-translation style, never word-for-word calques of English phrases.",
    "TECHNICAL TERMS STAY IN ENGLISH (Latin script): product, library and language names, protocols, acronyms, commands, code identifiers, HTTP methods and status codes, and established jargon developers say in English (e.g. " +
      KEEP_IN_ENGLISH.slice(0, 24).join(", ") +
      "). NEVER transliterate them into Arabic letters (write \"middleware\", not \"ميدل وير\") and never coin an unusual literal translation.",
    "When a well-known Arabic equivalent exists, you may give it once on first mention with the English in parentheses — e.g. \"الوسيط (middleware)\", \"نقطة النهاية (endpoint)\" — then use ONE form consistently for the rest of the course.",
    "Code blocks, file paths, terminal commands, JSON keys, variable/function names and error messages are NEVER translated. Code comments may be Arabic.",
    "Mixed text: put a space between Arabic words and English terms, and do not attach Arabic prefixes directly to Latin words (write \"و Express\" / \"باستخدام Express\", not \"وExpress\" or \"بـExpress\").",
    "Use Western digits (0-9) for numbers, versions and code-related values.",
    "Be concrete and practical: real examples from the course project, no filler, no exaggeration, no repeated sentences.",
  ].join("\n");
}

/**
 * Rules for narration text that is sent to text-to-speech (ElevenLabs).
 * @param {"ar" | "en"} language
 */
export function narrationStyleRules(language) {
  if (language !== "ar") {
    return [
      "NARRATION IS FOR THE EAR: conversational, short sentences (under ~20 words), one idea per sentence.",
      "No Markdown, no bullet symbols, no code, no URLs, no emojis. Never read code aloud character by character — describe what it does.",
      "Write numbers, symbols and abbreviations the way they are spoken when ambiguous (\"two hundred OK\", \"slash users\").",
    ].join("\n");
  }
  return [
    "NARRATION IS FOR THE EAR (it is read by an Arabic text-to-speech voice): natural spoken Modern Standard Arabic with a light, friendly Saudi instructor tone; short sentences (under ~20 words), one idea per sentence, smooth transitions (\"والآن\"، \"لاحظ أن\"، \"بعبارة أخرى\").",
    "No Markdown, no bullet symbols, no code blocks, no URLs, no emojis, no parentheses-heavy text. Never read code character by character — say what it does.",
    "Technical terms stay in English (Latin script) exactly as an Arab engineer says them out loud: \"REST API\", \"middleware\", \"JWT\", \"Express\". Do not transliterate them into Arabic letters and do not translate them literally.",
    "Write acronyms normally in capitals (API, JWT, SQL); the voice reads capitals letter by letter. Do not add dots or spaces between their letters.",
    "Write symbols and code-like tokens as speech: \"/users\" → \"المسار users\", \"200\" → \"الرمز مئتين\" only when it is a status code being explained; prefer words over symbols like →, =, &, #.",
    "Avoid long lists in one sentence; split them. Avoid rare words and heavy classical constructions a listener would stumble on.",
  ].join("\n");
}
