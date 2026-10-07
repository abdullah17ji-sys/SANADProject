"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  certificateFieldErrors,
  certificateSettingsSchema,
  CERTIFICATE_STATUSES,
  idSchema,
} from "@/lib/certificates/validation";
import {
  disableCertificates,
  discardSignatureUpload,
  removeSignature,
  saveCertificateSettings,
  setCertificateStatus,
  setSignature,
} from "@/repositories/certificate-repository";

/**
 * Server Actions for the Certificate tab (instructor). Reachable by direct
 * POST, so each one validates its own input; the repository re-reads the
 * session and RLS / the database functions decide.
 */

function refresh() {
  revalidatePath("/dashboard/courses", "layout");
}

const text = (form, key) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

export async function saveCertificateSettingsAction(_prev, formData) {
  const values = {
    courseId: text(formData, "courseId"),
    requireMaterials: formData.get("requireMaterials"),
    requireSurvey: formData.get("requireSurvey"),
    minQuizScore: text(formData, "minQuizScore"),
    instructorName: text(formData, "instructorName"),
  };
  const parsed = certificateSettingsSchema.safeParse(values);
  if (!parsed.success)
    return { error: "invalid", fields: certificateFieldErrors(parsed.error) };

  const result = await saveCertificateSettings(parsed.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true, savedAt: Date.now() };
}

export async function disableCertificatesAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  if (!courseId.success) return { error: "invalid" };
  const result = await disableCertificates(courseId.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

/** Called by the browser after it uploaded the image to Storage. */
export async function setSignatureAction(courseId, path) {
  const id = idSchema.safeParse(courseId);
  if (!id.success || typeof path !== "string") return { error: "invalid" };
  const result = await setSignature(id.data, path);
  if (!result.ok) {
    await discardSignatureUpload(id.data, path);
    return { error: result.reason };
  }
  refresh();
  return { ok: true };
}

export async function removeSignatureAction(courseId) {
  const id = idSchema.safeParse(courseId);
  if (!id.success) return { error: "invalid" };
  const result = await removeSignature(id.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function setCertificateStatusAction(certificateId, status) {
  const parsed = z
    .object({ id: idSchema, status: z.enum(CERTIFICATE_STATUSES) })
    .safeParse({ id: certificateId, status });
  if (!parsed.success) return { error: "invalid" };
  const result = await setCertificateStatus(parsed.data.id, parsed.data.status);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}
