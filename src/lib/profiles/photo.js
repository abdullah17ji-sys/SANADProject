/**
 * Profile photos (FR48). Pure helpers, no I/O: shared by the browser (pre-upload
 * check), the repository and the unit tests. The database re-checks the stored
 * value (profiles_profile_photo_shape) and Storage re-checks the folder.
 */

export const PROFILE_PHOTO_BUCKET = "profile-photos";

/** Must match the profile-photos bucket's file_size_limit. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** Allowed types -> file extension. No SVG: the bucket is public and SVG can carry script. */
export const PHOTO_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Client-side check of a chosen file. null = fine, otherwise an error code. */
export function photoError(file) {
  if (!PHOTO_TYPES[file?.type]) return "photo_type";
  if (!file.size || file.size > MAX_PHOTO_BYTES) return "photo_size";
  return null;
}

/**
 * Storage key for a new photo: `<userId>/<random>.<ext>`.
 * The first folder MUST be the user's id; the Storage policies key off it.
 */
export function buildPhotoPath(userId, mimeType, randomId) {
  return `${userId}/${randomId}.${PHOTO_TYPES[mimeType]}`;
}

/** True when `path` is a photo key directly inside this user's folder. */
export function isOwnPhotoPath(path, userId) {
  if (typeof path !== "string" || !userId || !path.startsWith(`${userId}/`))
    return false;
  const exts = [...new Set(Object.values(PHOTO_TYPES))].join("|");
  return new RegExp(`^[A-Za-z0-9-]{1,64}\\.(${exts})$`).test(
    path.slice(userId.length + 1),
  );
}

/** A full URL (e.g. Google's avatar) rather than a key in our bucket. */
export function isExternalPhoto(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

/** Two-letter initials for the fallback avatar. */
export function initials(text) {
  const words = (text || "?").trim().split(/\s+/);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)
  ).toUpperCase();
}
