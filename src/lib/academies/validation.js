import { z } from "zod";

/**
 * Pure validation for the Academy feature (FR03 create, FR04 update). No I/O,
 * so it is unit-tested directly and shared by Server Actions (the real gate)
 * and the form (UX only).
 *
 * The database enforces the same rules again (CHECK constraints, unique keys,
 * RLS and the bucket's size/type limits), so a client that skips this code
 * still cannot write bad data.
 */

export const ACADEMY_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  descriptionMax: 1000,
  slugMin: 3,
  slugMax: 40,
};

/** Must match the academy-branding bucket's file_size_limit. */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** Allowed logo types -> file extension. No SVG: the bucket is public and SVG can carry script. */
export const LOGO_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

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

/** An HTML checkbox sends "on" when ticked and nothing when not. */
const checkbox = z
  .unknown()
  .optional()
  .transform((v) => v === "on" || v === "true");

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(ACADEMY_LIMITS.slugMin)
  .max(ACADEMY_LIMITS.slugMax)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/)
  .refine((v) => !v.includes("--"));

const primaryColor = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v.toLowerCase()))
  .pipe(
    z
      .string()
      .regex(/^#[0-9a-f]{6}$/)
      .nullable(),
  )
  .optional()
  .transform((v) => v ?? null);

export const academyFieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(ACADEMY_LIMITS.nameMin)
    .max(ACADEMY_LIMITS.nameMax),
  description: optionalText(ACADEMY_LIMITS.descriptionMax),
  slug,
  primaryColor,
  visible: checkbox,
  maintenance: checkbox,
});

export const createAcademySchema = academyFieldsSchema;
export const updateAcademySchema = academyFieldsSchema.extend({
  academyId: uuid,
});

export const ACADEMY_FIELDS = [
  "name",
  "description",
  "slug",
  "primaryColor",
  "visible",
  "maintenance",
];

/** Client-side check of a chosen logo file. null = fine, otherwise an error code. */
export function logoError(file) {
  if (!LOGO_TYPES[file?.type]) return "logo_type";
  if (!file.size || file.size > MAX_LOGO_BYTES) return "logo_size";
  return null;
}

/**
 * Storage key for a new logo: `<academyId>/<random>.<ext>`.
 * The first folder MUST be the academy id; the Storage policies key off it.
 */
export function buildLogoPath(academyId, mimeType, randomId) {
  return `${academyId}/${randomId}.${LOGO_TYPES[mimeType]}`;
}

/** True when `path` is a logo key directly inside this academy's folder. */
export function isLogoPathInAcademy(path, academyId) {
  if (
    typeof path !== "string" ||
    !academyId ||
    !path.startsWith(`${academyId}/`)
  )
    return false;
  const exts = [...new Set(Object.values(LOGO_TYPES))].join("|");
  return new RegExp(`^[A-Za-z0-9-]{1,64}\\.(${exts})$`).test(
    path.slice(academyId.length + 1),
  );
}

/* ------------------------------------------------------------ settings pages */

const httpUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || /^https?:\/\/[^\s]+$/.test(v))
  .transform((v) => (v === "" ? null : v))
  .optional()
  .transform((v) => v ?? null);

/** Extra General-page fields; sent only by the Settings > General form. */
export const generalExtrasSchema = z.object({
  tagline: optionalText(120),
});
export const updateGeneralSchema = updateAcademySchema.extend(
  generalExtrasSchema.shape,
);
export const GENERAL_FIELDS = [...ACADEMY_FIELDS, "tagline"];

export const contactSchema = z.object({
  academyId: uuid,
  contactEmail: z
    .string()
    .trim()
    .max(254)
    .refine((v) => v === "" || z.string().email().safeParse(v).success)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .transform((v) => v ?? null),
  contactPhone: optionalText(30),
  supportUrl: httpUrl,
  socialTwitter: httpUrl,
  socialLinkedin: httpUrl,
  socialInstagram: httpUrl,
  socialYoutube: httpUrl,
});
export const CONTACT_FIELDS = [
  "contactEmail",
  "contactPhone",
  "supportUrl",
  "socialTwitter",
  "socialLinkedin",
  "socialInstagram",
  "socialYoutube",
];

export const POLICY_MAX = 20000;
export const policiesSchema = z.object({
  academyId: uuid,
  privacyPolicy: optionalText(POLICY_MAX),
  termsOfService: optionalText(POLICY_MAX),
});
export const POLICY_FIELDS = ["privacyPolicy", "termsOfService"];

export const maintenanceSchema = z.object({
  academyId: uuid,
  maintenance: checkbox,
});
