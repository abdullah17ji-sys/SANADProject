"use server";

import { revalidatePath } from "next/cache";
import {
  createAcademySchema,
  updateAcademySchema,
  ACADEMY_FIELDS,
} from "@/lib/academies/validation";
import { fieldErrors, formToObject, idSchema } from "@/lib/courses/validation";
import {
  createAcademy,
  updateAcademy,
  setAcademyLogo,
  removeAcademyLogo,
  setAcademyCover,
  removeAcademyCover,
  discardLogoUpload,
} from "@/repositories/academy-repository";

/**
 * Server Actions for the Academy page (FR03 create, FR04 update).
 *
 * Server Actions are reachable by direct POST, so each one validates its own
 * input and relies on the repository, which re-reads the session and runs
 * under RLS. Nothing here trusts ids or flags coming from the client.
 */

function refreshDashboard() {
  // The academy name/visibility also shows on the Courses pages.
  revalidatePath("/dashboard", "layout");
}

/** Values echoed back so the form can re-seed itself after React resets it. */
function echo(values) {
  return {
    name: values.name ?? "",
    description: values.description ?? "",
    slug: values.slug ?? "",
    primaryColor: values.primaryColor ?? "",
    visible: values.visible === "on" || values.visible === true,
    maintenance: values.maintenance === "on" || values.maintenance === true,
  };
}

function savedValues(data) {
  return echo({
    ...data,
    description: data.description ?? "",
    primaryColor: data.primaryColor ?? "",
  });
}

/** A taken URL is a field error on the slug, not a page-level one. */
function repoError(result, values) {
  if (result.reason === "slug_taken") {
    return {
      error: "invalid",
      fields: { slug: "taken" },
      values: echo(values),
    };
  }
  return { error: result.reason, values: echo(values) };
}

export async function createAcademyAction(_prev, formData) {
  const values = formToObject(formData, ACADEMY_FIELDS);
  const parsed = createAcademySchema.safeParse(values);
  if (!parsed.success)
    return {
      error: "invalid",
      fields: fieldErrors(parsed.error),
      values: echo(values),
    };

  const result = await createAcademy(parsed.data);
  if (!result.ok) return repoError(result, values);

  refreshDashboard();
  return {
    ok: true,
    created: true,
    id: result.id,
    savedAt: Date.now(),
    values: savedValues(parsed.data),
  };
}

export async function updateAcademyAction(_prev, formData) {
  const values = formToObject(formData, ["academyId", ...ACADEMY_FIELDS]);
  const parsed = updateAcademySchema.safeParse(values);
  if (!parsed.success)
    return {
      error: "invalid",
      fields: fieldErrors(parsed.error),
      values: echo(values),
    };

  const result = await updateAcademy(parsed.data);
  if (!result.ok) return repoError(result, values);

  refreshDashboard();
  return {
    ok: true,
    id: parsed.data.academyId,
    savedAt: Date.now(),
    values: savedValues(parsed.data),
  };
}

/** Records an image the browser already uploaded straight to Storage; drops the file if that fails. */
async function recordImage(setImage, academyId, path) {
  const id = idSchema.safeParse(academyId);
  if (!id.success || typeof path !== "string") return { error: "invalid" };

  const result = await setImage(id.data, path);
  if (!result.ok) {
    await discardLogoUpload(id.data, path);
    return { error: result.reason };
  }
  refreshDashboard();
  return { ok: true };
}

async function removeImage(removeFn, academyId) {
  const id = idSchema.safeParse(academyId);
  if (!id.success) return { error: "invalid" };

  const result = await removeFn(id.data);
  if (!result.ok) return { error: result.reason };
  refreshDashboard();
  return { ok: true };
}

/** Called by the browser AFTER it uploaded the logo straight to Storage. */
export async function setAcademyLogoAction(academyId, path) {
  return recordImage(setAcademyLogo, academyId, path);
}

export async function removeAcademyLogoAction(academyId) {
  return removeImage(removeAcademyLogo, academyId);
}

/** Called by the browser AFTER it uploaded the cover banner straight to Storage. */
export async function setAcademyCoverAction(academyId, path) {
  return recordImage(setAcademyCover, academyId, path);
}

export async function removeAcademyCoverAction(academyId) {
  return removeImage(removeAcademyCover, academyId);
}
