import { LessonContentSchema } from "@/lib/studio/schemas";
import { estimateReadingMinutes } from "@/lib/studio/lessons/status";

/**
 * Editor draft <-> LessonContent. Browser-safe. The draft keeps raw form values (strings, rows
 * that may be blank); toContent cleans them up and validates with LessonContentSchema, the same
 * schema the server re-checks on save.
 */

export function emptyDraft() {
  return {
    markdown: "",
    keyPoints: [""],
    examples: [],
    glossary: [],
    summary: "",
    activity: "",
    readingMinutes: "",
  };
}

const str = (v) => (typeof v === "string" ? v : "");

/** @param {object | null} content stored lesson content (may be partial or invalid) */
export function contentToDraft(content) {
  if (!content || typeof content !== "object") return emptyDraft();
  const keyPoints = Array.isArray(content.keyPoints) ? content.keyPoints.map(str) : [];
  return {
    markdown: str(content.markdown),
    keyPoints: keyPoints.length ? keyPoints : [""],
    examples: Array.isArray(content.examples)
      ? content.examples.map((e) => ({ title: str(e?.title), body: str(e?.body) }))
      : [],
    glossary: Array.isArray(content.glossary)
      ? content.glossary.map((g) => ({ term: str(g?.term), definition: str(g?.definition) }))
      : [],
    summary: str(content.summary),
    activity: str(content.activity),
    readingMinutes: Number.isFinite(content.readingMinutes) ? String(content.readingMinutes) : "",
  };
}

/**
 * Cleans a draft (drops blank list rows, fills reading time when empty) and validates it.
 * @returns {{ ok: true, content: object } | { ok: false, fields: string[] }}
 *   fields = top-level keys with problems ("markdown", "keyPoints", "glossary", ...)
 */
export function draftToContent(draft, language = "en") {
  const keep = (...values) => values.some((v) => v.trim() !== "");
  const candidate = {
    markdown: draft.markdown.replace(/\r\n?/g, "\n").trim(),
    keyPoints: draft.keyPoints.map((p) => p.trim()).filter(Boolean),
    examples: draft.examples
      .filter((e) => keep(e.title, e.body))
      .map((e) => ({ title: e.title.trim(), body: e.body.trim() })),
    glossary: draft.glossary
      .filter((g) => keep(g.term, g.definition))
      .map((g) => ({ term: g.term.trim(), definition: g.definition.trim() })),
    summary: draft.summary.trim(),
    activity: draft.activity.trim(),
  };
  const minutes = String(draft.readingMinutes ?? "").trim();
  candidate.readingMinutes =
    minutes === "" ? estimateReadingMinutes(candidate, language) : Number(minutes);

  const parsed = LessonContentSchema.safeParse(candidate);
  if (parsed.success) return { ok: true, content: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "markdown")))];
  return { ok: false, fields };
}

/** True when two drafts would save the same content. */
export function sameDraft(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
