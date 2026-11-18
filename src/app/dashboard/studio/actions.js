"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createProjectFromIdea, removeProject } from "@/lib/studio/brief/projects";
import { fieldErrors, intakeFromForm, knownReason } from "@/lib/studio/brief/logic";

/**
 * Studio hub Server Actions. Reachable by direct POST, so each one validates its own input;
 * the services re-read the session, check the instructor and run under RLS. redirect() throws,
 * so it stays outside any try/catch and after every error return.
 */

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

export async function deleteStudioProjectAction(projectId) {
  const result = await removeProject(projectId);
  if (!result.ok) return { error: knownReason(result.reason) };
  revalidatePath("/dashboard/studio");
  return { ok: true };
}
