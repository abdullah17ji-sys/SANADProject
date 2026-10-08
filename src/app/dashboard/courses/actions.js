"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createCourseSchema,
  updateCourseSchema,
  idSchema,
  fieldErrors,
  formToObject,
  detectMaterialType,
  materialMetadataSchema,
  MAX_UPLOAD_BYTES,
  COURSE_STATUSES,
} from "@/lib/courses/validation";
import {
  createAcademy,
  setAcademyVisibility,
  createCourse,
  updateCourse,
  setCourseStatus,
  deleteCourse,
  addMaterial,
  discardUpload,
  deleteMaterial,
  replaceMaterial,
  reorderMaterials,
  setMaterialAiEnabled,
  getOwnMaterial,
} from "@/repositories/course-repository";
import { scheduleIngestion, cancelIngestion } from "@/lib/ai/rag/trigger";

/**
 * Server Actions for the instructor Courses pages.
 *
 * Server Actions are reachable by direct POST, so every one of them validates
 * its own input and relies on the repository, which re-reads the session and
 * runs under RLS. Nothing here trusts ids or flags coming from the client.
 *
 * redirect() throws, so it always stays outside try/catch and after every
 * error return.
 */

const COURSE_FIELDS = ["title", "description", "category", "price"];

function refreshCourses() {
  revalidatePath("/dashboard/courses", "layout");
}

export async function createAcademyAction(_prev, formData) {
  const parsed = z
    .string()
    .trim()
    .min(2)
    .max(80)
    .safeParse(formData.get("name"));
  if (!parsed.success)
    return { error: "invalid", fields: { name: "required" } };
  const result = await createAcademy(parsed.data);
  if (!result.ok) return { error: result.reason };
  refreshCourses();
  return { ok: true };
}

export async function makeAcademyVisibleAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("academyId"));
  if (!id.success) return { error: "invalid" };
  const result = await setAcademyVisibility(id.data, true);
  if (!result.ok) return { error: result.reason };
  refreshCourses();
  return { ok: true };
}

export async function createCourseAction(_prev, formData) {
  const values = formToObject(formData, ["academyId", ...COURSE_FIELDS]);
  const parsed = createCourseSchema.safeParse(values);
  if (!parsed.success)
    return { error: "invalid", fields: fieldErrors(parsed.error), values };

  const result = await createCourse(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refreshCourses();
  redirect(`/dashboard/courses/${result.id}`);
}

export async function updateCourseAction(_prev, formData) {
  const values = formToObject(formData, ["courseId", ...COURSE_FIELDS]);
  const parsed = updateCourseSchema.safeParse(values);
  if (!parsed.success)
    return { error: "invalid", fields: fieldErrors(parsed.error), values };

  const result = await updateCourse(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refreshCourses();
  // Echo the saved (normalised) values so the reset form shows them.
  const saved = parsed.data;
  return {
    ok: true,
    savedAt: Date.now(),
    values: {
      title: saved.title,
      description: saved.description ?? "",
      category: saved.category ?? "",
      price: String(saved.price),
    },
  };
}

export async function setCourseStatusAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("courseId"));
  const status = z.enum(COURSE_STATUSES).safeParse(formData.get("status"));
  if (!id.success || !status.success) return { error: "invalid" };

  const result = await setCourseStatus(id.data, status.data);
  if (!result.ok) return { error: result.reason };

  refreshCourses();
  return { ok: true };
}

export async function deleteCourseAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("courseId"));
  if (!id.success) return { error: "invalid" };

  const result = await deleteCourse(id.data);
  if (!result.ok) return { error: result.reason };

  refreshCourses();
  redirect("/dashboard/courses");
}

const recordSchema = materialMetadataSchema.extend({
  courseId: idSchema,
  path: z.string().min(1).max(200),
  fileName: z.string().max(500),
  size: z.number().int().min(0).max(MAX_UPLOAD_BYTES),
  mimeType: z.string().max(200).optional().default(""),
});

/** Called by the browser AFTER it uploaded the file straight to Storage. */
export async function recordMaterialAction(input) {
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) {
    if (input?.courseId && input?.path)
      await discardUpload(input.courseId, input.path);
    return { error: "invalid" };
  }
  const { courseId, path, title, type, size, mimeType } = parsed.data;

  const result = await addMaterial({
    courseId,
    path,
    title,
    type,
    sizeBytes: size,
    mimeType,
  });
  if (!result.ok) {
    await discardUpload(courseId, path);
    return { error: result.reason };
  }

  await scheduleIngestion(result.id);
  refreshCourses();
  return { ok: true };
}

export async function deleteMaterialAction(materialId) {
  const id = idSchema.safeParse(materialId);
  if (!id.success) return { error: "invalid" };
  const result = await deleteMaterial(id.data);
  if (!result.ok) return { error: result.reason };
  refreshCourses();
  return { ok: true };
}

export async function reorderMaterialsAction(courseId, orderedIds) {
  const parsed = z
    .object({ courseId: idSchema, orderedIds: z.array(idSchema).max(500) })
    .safeParse({ courseId, orderedIds });
  if (!parsed.success) return { error: "invalid" };
  const result = await reorderMaterials(
    parsed.data.courseId,
    parsed.data.orderedIds,
  );
  if (!result.ok) return { error: result.reason };
  refreshCourses();
  return { ok: true };
}

const replaceSchema = z.object({
  materialId: idSchema,
  courseId: idSchema,
  path: z.string().min(1).max(200),
  fileName: z.string().max(500),
  size: z.number().int().min(0).max(MAX_UPLOAD_BYTES),
  mimeType: z.string().max(200).optional().default(""),
});

/** Called by the browser AFTER it uploaded the replacement file to Storage. */
export async function replaceMaterialAction(input) {
  const parsed = replaceSchema.safeParse(input);
  if (!parsed.success) {
    if (input?.courseId && input?.path)
      await discardUpload(input.courseId, input.path);
    return { error: "invalid" };
  }
  const { materialId, courseId, path, fileName, size, mimeType } = parsed.data;
  const result = await replaceMaterial({
    materialId,
    path,
    type: detectMaterialType(fileName, mimeType),
    sizeBytes: size,
    mimeType,
  });
  if (!result.ok) {
    await discardUpload(courseId, path);
    return { error: result.reason };
  }
  // FR10: the old version stays searchable until the new one is fully ingested.
  await scheduleIngestion(materialId);
  refreshCourses();
  return { ok: true };
}

/** FR72 / FR08 — per-material AI extraction switch. */
export async function setMaterialAiAction(materialId, enabled) {
  const parsed = z
    .object({ materialId: idSchema, enabled: z.boolean() })
    .safeParse({ materialId, enabled });
  if (!parsed.success) return { error: "invalid" };

  const result = await setMaterialAiEnabled(
    parsed.data.materialId,
    parsed.data.enabled,
  );
  if (!result.ok) return { error: result.reason };
  if (parsed.data.enabled) await scheduleIngestion(parsed.data.materialId);
  else await cancelIngestion(parsed.data.materialId);
  refreshCourses();
  return { ok: true };
}

/** FR72 — retry a failed AI extraction. */
export async function retryMaterialAiAction(materialId) {
  const id = idSchema.safeParse(materialId);
  if (!id.success) return { error: "invalid" };
  const result = await getOwnMaterial(id.data);
  if (!result.ok) return { error: result.reason };
  await scheduleIngestion(id.data);
  refreshCourses();
  return { ok: true };
}
