"use server";

import { redirect } from "next/navigation";
import { updateOwnName } from "@/repositories/profile-repository";
import { HOME_DESTINATION, safeRedirectPath } from "@/lib/auth/redirect";

/**
 * Server Action for the onboarding name step.
 *
 * Re-verifies the session itself — Server Actions are reachable by direct POST,
 * not only through the UI, so they are treated as public endpoints. The write
 * goes through the caller's own session under RLS, never the admin client.
 *
 * The redirect happens HERE rather than in the client. Navigating from an
 * effect meant router.refresh() re-ran this page's own "already onboarded"
 * branch, which redirected home and won the race. The target is the dashboard
 * (it used to be the temporary /welcome page), or the
 * validated `next` the user was heading to (e.g. the academy they joined from). redirect() works by throwing, so it must stay outside try/catch and
 * below every error return.
 */
export async function saveNameAction(_prevState, formData) {
  const name = formData.get("name");
  const result = await updateOwnName(typeof name === "string" ? name : "");

  if (!result.ok) {
    if (result.reason === "unauthenticated") return { error: "not_configured" };
    if (result.reason === "invalid") return { error: "invalid" };
    return { error: "provider_down" };
  }

  redirect(safeRedirectPath(formData.get("next"), HOME_DESTINATION));
}
