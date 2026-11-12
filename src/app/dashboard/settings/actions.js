"use server";

import { revalidatePath } from "next/cache";
import {
  GENERAL_FIELDS,
  CONTACT_FIELDS,
  POLICY_FIELDS,
  updateGeneralSchema,
  contactSchema,
  policiesSchema,
  maintenanceSchema,
} from "@/lib/academies/validation";
import { fieldErrors, formToObject } from "@/lib/courses/validation";
import {
  updateAcademy,
  updateAcademyContact,
  updateAcademyPolicies,
  setAcademyMaintenance,
  isInstructorAccount,
} from "@/repositories/academy-repository";
import {
  discardOwnPhotoUpload,
  removeOwnPhoto,
  setOwnPhoto,
  updateOwnName,
} from "@/repositories/profile-repository";
import { createClient } from "@/lib/supabase/server";
import { mergeNotificationPreferences } from "@/lib/auth/notification-preferences";

/**
 * Server Actions for the instructor Settings pages. Each one validates its own
 * input; the repositories re-read the session and run under RLS, so nothing
 * here trusts ids or flags coming from the client.
 *
 * The raw submitted values are echoed back so the form can re-seed itself
 * after React resets it.
 */

function refresh() {
  revalidatePath("/dashboard", "layout");
}

function invalid(parsed, values) {
  return { error: "invalid", fields: fieldErrors(parsed.error), values };
}

function done(values) {
  refresh();
  return { ok: true, savedAt: Date.now(), values };
}

function repoError(result, values) {
  if (result.reason === "slug_taken")
    return { error: "invalid", fields: { slug: "taken" }, values };
  return { error: result.reason, values };
}

export async function updateGeneralAction(_prev, formData) {
  const values = formToObject(formData, ["academyId", ...GENERAL_FIELDS]);
  const parsed = updateGeneralSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed, values);
  const result = await updateAcademy(parsed.data);
  return result.ok ? done(values) : repoError(result, values);
}

export async function updateContactAction(_prev, formData) {
  const values = formToObject(formData, ["academyId", ...CONTACT_FIELDS]);
  const parsed = contactSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed, values);
  const result = await updateAcademyContact(parsed.data);
  return result.ok ? done(values) : repoError(result, values);
}

export async function updatePoliciesAction(_prev, formData) {
  const values = formToObject(formData, ["academyId", ...POLICY_FIELDS]);
  const parsed = policiesSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed, values);
  const result = await updateAcademyPolicies(parsed.data);
  return result.ok ? done(values) : repoError(result, values);
}

export async function updateMaintenanceAction(_prev, formData) {
  const values = formToObject(formData, ["academyId", "maintenance"]);
  const parsed = maintenanceSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed, values);
  const result = await setAcademyMaintenance(
    parsed.data.academyId,
    parsed.data.maintenance,
  );
  return result.ok ? done(values) : repoError(result, values);
}

export async function updateProfileAction(_prev, formData) {
  const values = formToObject(formData, ["name"]);
  const result = await updateOwnName(values.name ?? "");
  if (!result.ok) {
    return {
      error: result.reason === "invalid" ? "invalid" : "unknown",
      fields: result.reason === "invalid" ? { name: "invalid" } : undefined,
      values,
    };
  }
  return done(values);
}

/** Called by the browser after it uploaded the photo into the user's own folder. */
export async function setProfilePhotoAction(path) {
  if (typeof path !== "string") return { error: "invalid" };
  const result = await setOwnPhoto(path);
  if (!result.ok) {
    await discardOwnPhotoUpload(path);
    return { error: result.reason === "invalid" ? "invalid" : "unknown" };
  }
  refresh();
  return { ok: true };
}

export async function removeProfilePhotoAction() {
  const result = await removeOwnPhoto();
  if (!result.ok) return { error: "unknown" };
  refresh();
  return { ok: true };
}

/** Stored in the caller's own auth metadata: private, unlike the publicly readable profiles table. */
export async function updateNotificationsAction(_prev, formData) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { error: "unknown" };
  const prefs = mergeNotificationPreferences(
    user.user_metadata?.notification_prefs,
    formData,
    await isInstructorAccount(),
  );
  const { error } = await supabase.auth.updateUser({
    data: { notification_prefs: prefs },
  });
  if (error) return { error: "unknown", values: prefs };
  return { ok: true, savedAt: Date.now(), values: prefs };
}
