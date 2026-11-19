import { getLiveConfig, getRecordingConfig } from "@/lib/live/config";
import { createLiveKitProvider } from "@/lib/live/livekit-provider";

/**
 * NFR14: the app talks to real-time video only through this interface, so LiveKit can be
 * replaced without touching the services. Server-only.
 *
 * @typedef {Object} LiveProvider
 * @property {string} serverUrl  what the browser connects to
 * @property {(o: { room: string, identity: string, name: string, role: "host" | "student",
 *   metadata?: string, allow?: StudentAllow }) => Promise<string>} issueToken
 *   room-scoped, time-limited (NFR10); students may only publish what `allow` permits
 * @property {(room: string) => Promise<void>} endRoom      disconnects everyone
 * @property {(room: string, identity: string) => Promise<void>} removeParticipant
 * @property {(room: string, identity: string, kind: "microphone" | "camera") => Promise<boolean>} turnOff
 *   mutes that track; false when the participant isn't publishing it
 * @property {(room: string, identity: string, allow: StudentAllow) => Promise<void>} setAllowed
 *   changes what a participant may publish, right away
 * @property {(room: string) => Promise<{ identity: string, role: string }[]>} listParticipants
 * @property {(room: string, filepath: string) => Promise<string>} startRecording
 *   FR35: records the room to `filepath` in the materials bucket; returns the recording id
 * @property {(recordingId: string) => Promise<void>} stopRecording
 * @property {(recordingId: string) => Promise<{ status: "active" | "complete" | "failed",
 *   sizeBytes?: number | null }>} getRecording
 *
 * @typedef {{ talk: boolean, video: boolean, share: boolean }} StudentAllow
 */

export class LiveNotConfiguredError extends Error {
  constructor() {
    super(
      "Live sessions are not configured (LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET)",
    );
    this.name = "LiveNotConfiguredError";
  }
}

let provider;

/** @returns {LiveProvider} */
export function getLiveProvider() {
  if (provider) return provider;
  const config = getLiveConfig();
  if (!config) throw new LiveNotConfiguredError();
  provider = createLiveKitProvider(config, getRecordingConfig());
  return provider;
}

export function isLiveConfigured() {
  return getLiveConfig() !== null;
}

/** FR35: recording needs live sessions and somewhere to upload the file. */
export function isRecordingConfigured() {
  return isLiveConfigured() && getRecordingConfig() !== null;
}
