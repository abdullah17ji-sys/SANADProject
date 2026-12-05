import { z } from "zod";

/**
 * Pure validation for the Courses feature. No I/O here, so it is unit-tested
 * directly and shared by Server Actions (the real gate) and forms (UX only).
 *
 * The database enforces the same rules again (CHECK constraints + RLS), so a
 * client that skips this code still cannot write bad data.
 */

export const COURSE_LIMITS = {
  titleMax: 120,
  descriptionMax: 2000,
  categoryMax: 60,
  priceMax: 100000,
};

/** 50 MB — the Supabase free-tier per-file ceiling. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const MATERIAL_TYPES = [
  "pdf",
  "video",
  "image",
  "presentation",
  "document",
  "other",
];
export const materialMetadataSchema = z.object({
  title: z.string().trim().min(1).max(200),
  type: z.enum(MATERIAL_TYPES),
});

export const COURSE_STATUSES = ["draft", "published", "archived"];

const uuid = z.string().uuid();

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const price = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === "string" ? v.trim() : v))
  .transform((v) => (v === "" ? 0 : Number(v)))
  .pipe(
    z
      .number()
      .finite()
      .min(0)
      .max(COURSE_LIMITS.priceMax)
      .refine((n) => Math.round(n * 100) === n * 100, "max_two_decimals"),
  );

export const courseFieldsSchema = z.object({
  title: z.string().trim().min(1).max(COURSE_LIMITS.titleMax),
  description: optionalText(COURSE_LIMITS.descriptionMax),
  category: optionalText(COURSE_LIMITS.categoryMax),
  price,
});

export const createCourseSchema = courseFieldsSchema.extend({
  academyId: uuid,
});
export const updateCourseSchema = courseFieldsSchema.extend({ courseId: uuid });

export const idSchema = uuid;

/**
 * Allowed status transitions. Deleting is separate (only when no students).
 *   draft     -> published
 *   published -> archived | draft (only while nobody is enrolled; checked by the caller)
 *   archived  -> published
 */
const TRANSITIONS = {
  draft: ["published"],
  published: ["archived", "draft"],
  archived: ["published"],
};

export function canTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

/** Reads a FormData (or plain object) into a plain object of strings. */
export function formToObject(form, keys) {
  const get = (k) =>
    typeof form?.get === "function" ? form.get(k) : form?.[k];
  const out = {};
  for (const k of keys) {
    const v = get(k);
    out[k] = typeof v === "string" || typeof v === "number" ? v : undefined;
  }
  return out;
}

/** Maps a zod error to { field: code } so the form can show one message per field. */
export function fieldErrors(zodError) {
  const out = {};
  for (const issue of zodError.issues) {
    const field = issue.path[0];
    if (field && !out[field]) {
      out[field] =
        issue.code === "too_small"
          ? "required"
          : issue.code === "too_big"
            ? "too_long"
            : "invalid";
    }
  }
  return out;
}

/**
 * { field: code } for a quiz or survey question form. Custom refinements keep
 * their own code (e.g. "options_count"); the "question" path prefix is skipped.
 */
export function questionFieldErrors(zodError) {
  const out = {};
  for (const issue of zodError.issues) {
    const field = issue.path.find((p) => p !== "question") ?? "form";
    if (out[field]) continue;
    if (issue.code === "custom") out[field] = issue.message;
    else if (issue.code === "too_small") out[field] = "required";
    else if (issue.code === "too_big") out[field] = "too_long";
    else out[field] = "invalid";
  }
  return out;
}

const EXT_TYPES = {
  pdf: "pdf",
  ppt: "presentation",
  pptx: "presentation",
  key: "presentation",
  odp: "presentation",
  doc: "document",
  docx: "document",
  odt: "document",
  rtf: "document",
  txt: "document",
  md: "document",
  xls: "document",
  xlsx: "document",
  csv: "document",
};

const MEDIA_EXT_TYPES = {
  mp4: "video",
  webm: "video",
  mov: "video",
  m4v: "video",
  avi: "video",
  mkv: "video",
  ogv: "video",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  avif: "image",
  bmp: "image",
  svg: "image",
};

/** Extension of a file name, lower-case, letters/digits only, or "" if none/unsafe. */
export function fileExtension(name) {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(String(name ?? "").trim());
  return m ? m[1].toLowerCase() : "";
}

/** Chooses the material_type enum value for an uploaded file. */
export function detectMaterialType(fileName, mimeType) {
  const mime = String(mimeType ?? "").toLowerCase();
  const ext = fileExtension(fileName);
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";
  if (mime.includes("presentation") || mime.includes("powerpoint"))
    return "presentation";
  if (EXT_TYPES[ext]) return EXT_TYPES[ext];
  if (
    mime.startsWith("text/") ||
    mime.includes("word") ||
    mime.includes("document")
  )
    return "document";
  if (MEDIA_EXT_TYPES[ext]) return MEDIA_EXT_TYPES[ext];
  return "other";
}

/**
 * Storage key for a new upload: `<courseId>/<random>.<ext>`.
 * The first folder MUST be the course id — the Storage RLS policies key off it.
 * The original (possibly Arabic) file name is kept in course_materials.title,
 * never in the key, because Storage rejects many non-ASCII keys.
 */
export function buildStoragePath(courseId, fileName, randomId) {
  const ext = fileExtension(fileName);
  return `${courseId}/${randomId}${ext ? "." + ext : ""}`;
}

/** True when `path` is a key inside this course's folder (and nothing sneaky). */
export function isPathInCourse(path, courseId) {
  if (typeof path !== "string" || !courseId) return false;
  const re = new RegExp(`^${courseId}/[A-Za-z0-9-]{1,64}(\\.[a-z0-9]{1,10})?$`);
  return re.test(path);
}

/** Material title from a file name: drop the extension, trim, cap the length. */
export function titleFromFileName(name) {
  const base = String(name ?? "")
    .replace(/\.[A-Za-z0-9]{1,10}$/, "")
    .trim();
  return (base || "file").slice(0, 200);
}
