import { z } from "zod";

/**
 * Live session configuration (LiveKit Cloud). Server-only: no NEXT_PUBLIC_ prefix; the
 * browser gets the server URL from the join action, together with its token.
 * Parsed lazily, so missing keys only switch live sessions off; the rest of the app works.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "lib/live/config.js was imported in the browser — never do this.",
  );
}

const schema = z.object({
  LIVEKIT_URL: z.string().regex(/^wss?:\/\//, "must start with wss://"),
  LIVEKIT_API_KEY: z.string().min(1),
  LIVEKIT_API_SECRET: z.string().min(1),
  // NFR10: tokens are time-limited.
  LIVE_TOKEN_TTL_MINUTES: z.coerce.number().int().min(5).max(480).default(120),
});

let cached;

/** @returns {z.infer<typeof schema> | null} null when LiveKit isn't configured */
export function getLiveConfig() {
  if (cached !== undefined) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success && process.env.LIVEKIT_URL) {
    console.error(
      "[live] LiveKit configuration is invalid:",
      parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  }
  cached = parsed.success ? parsed.data : null;
  return cached;
}

/**
 * FR35 / FR66: recordings go straight from LiveKit into the course-materials bucket through
 * Supabase Storage's S3-compatible endpoint (Project Settings → Storage → S3 access keys).
 * Without these keys recording is simply not offered.
 */
const recordingSchema = z.object({
  LIVE_RECORDING_S3_ENDPOINT: z.string().url(),
  LIVE_RECORDING_S3_REGION: z.string().min(1),
  LIVE_RECORDING_S3_ACCESS_KEY: z.string().min(1),
  LIVE_RECORDING_S3_SECRET: z.string().min(1),
  LIVE_RECORDING_S3_BUCKET: z.string().min(1).default("course-materials"),
});

let cachedRecording;

/** @returns {z.infer<typeof recordingSchema> | null} null when recording isn't configured */
export function getRecordingConfig() {
  if (cachedRecording !== undefined) return cachedRecording;
  const parsed = recordingSchema.safeParse(process.env);
  if (!parsed.success && process.env.LIVE_RECORDING_S3_ENDPOINT) {
    console.error(
      "[live] recording configuration is invalid:",
      parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  }
  cachedRecording = parsed.success ? parsed.data : null;
  return cachedRecording;
}

/** Test hook. */
export function resetLiveConfig() {
  cached = undefined;
  cachedRecording = undefined;
}
