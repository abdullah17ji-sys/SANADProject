"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { idSchema } from "@/lib/courses/validation";
import {
  endSession,
  joinSession,
  liveAttendance,
  moderate,
  setStudentAllow,
} from "@/services/live-session-service";
import {
  startRecording,
  stopRecording,
} from "@/services/live-recording-service";
import { isRecordingConfigured } from "@/lib/live/provider";

/** Room Server Actions. Each validates its input; the service authorizes the caller. */

export async function joinSessionAction(sessionId) {
  if (!idSchema.safeParse(sessionId).success) return { error: "invalid" };
  const result = await joinSession(sessionId);
  if (!result.ok) return { error: result.reason };
  return {
    token: result.token,
    serverUrl: result.serverUrl,
    host: result.host,
    allow: result.allow,
    // FR35: only the host records, and only when recording storage is set up.
    canRecord: result.host && isRecordingConfigured(),
    recording: result.session.recording?.status === "recording",
  };
}

export async function startRecordingAction(sessionId) {
  if (!idSchema.safeParse(sessionId).success) return { error: "invalid" };
  const result = await startRecording(sessionId);
  return result.ok ? { ok: true } : { error: result.reason };
}

export async function stopRecordingAction(sessionId) {
  if (!idSchema.safeParse(sessionId).success) return { error: "invalid" };
  const result = await stopRecording(sessionId);
  return result.ok ? { ok: true } : { error: result.reason };
}

export async function endSessionAction(sessionId) {
  if (!idSchema.safeParse(sessionId).success) return { error: "invalid" };
  const result = await endSession(sessionId);
  if (!result.ok) return { error: result.reason };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

const moderateSchema = z.object({
  sessionId: idSchema,
  identity: idSchema.optional(),
  action: z.enum([
    "mute",
    "camera_off",
    "remove",
    "mute_all",
    "cameras_off_all",
  ]),
});

export async function moderateAction(input) {
  const parsed = moderateSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const result = await moderate(parsed.data);
  return result.ok ? { ok: true } : { error: result.reason };
}

const allowSchema = z.object({
  sessionId: idSchema,
  allow: z.object({
    talk: z.boolean(),
    video: z.boolean(),
    share: z.boolean(),
  }),
});

/** The host switches what students may use in the room (microphone / camera / screen). */
export async function studentAllowAction(input) {
  const parsed = allowSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const result = await setStudentAllow(parsed.data);
  return result.ok ? { ok: true } : { error: result.reason };
}

/** The host's live attendance list for the session. */
export async function liveAttendanceAction(sessionId) {
  if (!idSchema.safeParse(sessionId).success) return { error: "invalid" };
  const result = await liveAttendance(sessionId);
  return result.ok ? { students: result.students } : { error: result.reason };
}
