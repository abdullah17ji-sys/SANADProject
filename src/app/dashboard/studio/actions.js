"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createProjectFromIdea, removeProject } from "@/lib/studio/brief/projects";
import { fieldErrors, intakeFromForm, knownReason } from "@/lib/studio/brief/logic";
import { startProject } from "@/lib/studio/builder/service";
import { startFromForm } from "@/lib/studio/builder/logic";

/**
 * Studio hub Server Actions. Reachable by direct POST, so each one validates its own input;
 * the services re-read the session, check the instructor and run under RLS. redirect() throws,
 * so it stays outside any try/catch and after every error return.
 */

/** "From an idea": a project planned from an idea (brief -> full syllabus), opens on its Brief tab. */
export async function createStudioProjectAction(_prev, formData) {
  const values = intakeFromForm(formData);
  const result = await createProjectFromIdea(values);
  if (!result.ok) {
    return {
      error: knownReason(result.reason),
      fields: result.error ? fieldErrors(result.error) : {},
      values,
    };
  }
  revalidatePath("/dashboard/studio");
  redirect(`/dashboard/studio/${result.project.id}/brief`);
}

/** Start building lessons for an existing course, or for a quick new one. */
export async function startStudioProjectAction(_prev, formData) {
  const values = startFromForm(formData);
  const result = await startProject(values);
  if (!result.ok) {
    return { error: result.detail === "no_academy" ? "no_academy" : knownReason(result.reason), values };
  }
  revalidatePath("/dashboard/studio");
  if (values.source === "new") revalidatePath("/dashboard/courses", "layout");
  redirect(`/dashboard/studio/${result.projectId}`);
}

export async function deleteStudioProjectAction(projectId) {
  const result = await removeProject(projectId);
  if (!result.ok) return { error: knownReason(result.reason) };
  revalidatePath("/dashboard/studio");
  return { ok: true };
}
