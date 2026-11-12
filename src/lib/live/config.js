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

/** Test hook. */
export function resetLiveConfig() {
  cached = undefined;
}
