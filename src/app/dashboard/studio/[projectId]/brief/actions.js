"use server";

import { revalidatePath } from "next/cache";
import { generateBrief, saveBrief } from "@/lib/studio/brief/service";
import { updateProjectIntake } from "@/lib/studio/brief/projects";
import { fieldErrors, knownReason } from "@/lib/studio/brief/logic";

/**
 * Brief tab Server Actions. Public endpoints: the services validate every argument with zod,
 * re-read the session and only touch the caller's own project (instructor filter + RLS).
 * Generation runs inside the page's maxDuration (see page.js).
 */

function refresh(projectId) {
  // The layout (header title + stage badge) and the hub list both show what changed.
  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
  revalidatePath("/dashboard/studio");
}

export async function generateBriefAction(projectId, options) {
  const instruction = typeof options?.instruction === "string" ? options.instruction : "";
  const result = await generateBrief(projectId, { instruction });
  if (!result.ok) return { error: knownReason(result.reason) };
  refresh(projectId);
  return { ok: true, brief: result.brief, title: result.project.title, savedAt: Date.now() };
}

export async function saveBriefAction(projectId, brief) {
  const result = await saveBrief(projectId, brief);
  if (!result.ok) {
    return {
      error: knownReason(result.reason),
      fields: result.error ? fieldErrors(result.error) : {},
    };
  }
  refresh(projectId);
  return { ok: true, brief: result.brief, savedAt: Date.now() };
}

export async function saveIntakeAction(projectId, intake) {
  const result = await updateProjectIntake(projectId, intake);
  if (!result.ok) {
    return {
      error: knownReason(result.reason),
      fields: result.error ? fieldErrors(result.error) : {},
    };
  }
  refresh(projectId);
  return { ok: true, savedAt: Date.now() };
}
