import { z } from "zod";

/**
 * Pure validation for certificates. No I/O: shared by the Server Actions (the
 * real gate) and unit tests. The database re-checks min score 0–100 and the
 * instructor name length, and verify_certificate() re-checks the code format.
 */

export const CERTIFICATE_LIMITS = { instructorNameMax: 120 };
export const CERTIFICATE_STATUSES = ["valid", "revoked"];

const uuid = z.string().uuid();
export const idSchema = uuid;

/** Certificate codes are 12 URL-safe characters; accept 8–64 to stay lenient. */
export const CODE_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const codeSchema = z.string().trim().regex(CODE_PATTERN);

const checkbox = z
  .union([
    z.literal("on"),
    z.literal("true"),
    z.literal(""),
    z.null(),
    z.undefined(),
  ])
  .optional()
  .transform((v) => v === "on" || v === "true");

const minScore = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((v) => (typeof v === "string" ? v.trim() : v))
  .transform((v) => (v === "" || v == null ? null : Number(v)))
  .pipe(z.number().int().min(0).max(100).nullable());

export const certificateSettingsSchema = z.object({
  courseId: uuid,
  requireMaterials: checkbox,
  requireSurvey: checkbox,
  minQuizScore: minScore,
  instructorName: z
    .string()
    .trim()
    .max(CERTIFICATE_LIMITS.instructorNameMax)
    .transform((v) => v || null),
});

/** { field: code } for a zod error, one entry per field. */
export function certificateFieldErrors(zodError) {
  const out = {};
  for (const issue of zodError.issues) {
    const field = issue.path[0] ?? "form";
    if (out[field]) continue;
    // Only the name can be "too long"; a score out of 0–100 is just invalid.
    if (field === "instructorName" && issue.code === "too_big")
      out[field] = "too_long";
    else out[field] = "invalid";
  }
  return out;
}
