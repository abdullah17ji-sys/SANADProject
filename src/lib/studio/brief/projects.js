import { z } from "zod";
import { getOwnAcademy, isInstructor } from "@/repositories/academy-repository";
import {
  createStudioProject,
  deleteStudioProject,
  getStudioProject,
  studioFailure,
  studioSession,
  updateStudioProject,
} from "@/repositories/studio-repository";
import { brandFromAcademy, IntakeSchema, readIntake, withIntake } from "@/lib/studio/brief/logic";

/**
 * Studio hub + intake data access (server-only). Every call runs under the caller's session;
 * the studio repository adds the instructor_id filter and RLS is the real boundary.
 */

if (typeof window !== "undefined") {
  throw new Error("lib/studio/brief/projects.js was imported in the browser — never do this.");
}

const idSchema = z.string().uuid();

/** studio_projects.settings exactly as stored (readSettings() drops keys it does not know). */
async function rawSettings(session, projectId) {
  const { data, error } = await session.supabase
    .from("studio_projects")
    .select("settings")
    .eq("id", projectId)
    .eq("instructor_id", session.user.id)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, settings: data.settings ?? {} };
}

/** The intake extras of a project (target hours). Never throws. */
export async function getProjectIntake(projectId) {
  if (!idSchema.safeParse(projectId).success) return { targetHours: null };
  const s = await studioSession();
  if (!s) return { targetHours: null };
  const res = await rawSettings(s, projectId);
  return res.ok ? readIntake(res.settings) : { targetHours: null };
}

/**
 * New project from the hub's idea form. Instructors only. The academy (if any) becomes the
 * project's academy and its name/colour/logo seed settings.brand for the video.
 * @returns {Promise<{ ok: true, project: object } | { ok: false, reason: string, fields?: object }>}
 */
export async function createProjectFromIdea(input) {
  const parsed = IntakeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", error: parsed.error };

  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await isInstructor())) return { ok: false, reason: "forbidden" };

  const academy = await getOwnAcademy().catch(() => null);
  const brand = brandFromAcademy(academy);
  const { idea, language, audience, level, targetHours } = parsed.data;
  const settings = withIntake(brand ? { brand } : {}, { targetHours: targetHours ?? null });

  const result = await createStudioProject({
    idea,
    language,
    audience,
    level,
    academyId: academy?.id ?? null,
    settings,
  });
  if (!result.ok) return { ok: false, reason: result.reason === "duplicate" ? "invalid" : result.reason };
  return { ok: true, project: result.project };
}

/** Save the idea + inputs edited on the Brief tab. Keeps every other settings key. */
export async function updateProjectIntake(projectId, input) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const parsed = IntakeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", error: parsed.error };

  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const current = await rawSettings(s, projectId);
  if (!current.ok) return { ok: false, reason: current.reason };

  const { idea, language, audience, level, targetHours } = parsed.data;
  const result = await updateStudioProject(projectId, {
    idea,
    language,
    audience,
    level,
    settings: withIntake(current.settings, { targetHours: targetHours ?? null }),
  });
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, project: result.project, intake: { targetHours: targetHours ?? null } };
}

/** Delete one of the caller's projects (lessons/media/jobs rows cascade in the database). */
export async function removeProject(projectId) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const project = await getStudioProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };
  const result = await deleteStudioProject(projectId);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}
