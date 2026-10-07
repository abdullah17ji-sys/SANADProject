import { createAdminClient } from "@/lib/supabase/admin";
import { toVectorLiteral } from "@/lib/ai/embeddings";

/**
 * Ingestion writes. Uses the service-role client (bypasses RLS), so it is only
 * called from the ingestion worker, never with a user-supplied course or material id.
 */

const BUCKET = "course-materials";
const INSERT_BATCH = 50;

const admin = () => createAdminClient();

function check(error) {
  if (error) throw new Error(error.message);
}

export async function enqueueIngestion(materialId, courseId) {
  const db = admin();
  const { error } = await db
    .from("material_ingestion_jobs")
    .insert({ material_id: materialId, course_id: courseId });
  // 23505: a queued or processing job already exists for this material.
  if (error && error.code !== "23505") check(error);
  await setMaterialStatus(materialId, "queued", null);
}

/** Queues a job for every queued material that has none (missed trigger, older uploads). */
export async function enqueueOrphanedMaterials() {
  const db = admin();
  const { data: queued, error } = await db
    .from("course_materials")
    .select("id, course_id")
    .eq("ai_enabled", true)
    .eq("ai_status", "queued");
  check(error);
  if (!queued?.length) return 0;

  const { data: active, error: jobsError } = await db
    .from("material_ingestion_jobs")
    .select("material_id")
    .in("status", ["queued", "processing"])
    .in(
      "material_id",
      queued.map((m) => m.id),
    );
  check(jobsError);

  const busy = new Set(active.map((j) => j.material_id));
  const orphans = queued.filter((m) => !busy.has(m.id));
  for (const m of orphans) await enqueueIngestion(m.id, m.course_id);
  return orphans.length;
}

/** @returns {Promise<object | null>} the claimed job, or null when the queue is empty */
export async function claimJob() {
  const { data, error } = await admin().rpc("claim_ingestion_job");
  check(error);
  return data?.[0] ?? null;
}

export async function getJobMaterial(materialId) {
  const { data, error } = await admin()
    .from("course_materials")
    .select(
      "id, course_id, title, type, file_url, ai_enabled, ai_active_hash, courses(title, academy_id)",
    )
    .eq("id", materialId)
    .maybeSingle();
  check(error);
  return data;
}

export async function downloadMaterial(path) {
  const { data, error } = await admin().storage.from(BUCKET).download(path);
  check(error);
  return Buffer.from(await data.arrayBuffer());
}

export async function updateJob(jobId, patch) {
  const { error } = await admin()
    .from("material_ingestion_jobs")
    .update(patch)
    .eq("id", jobId);
  check(error);
}

export async function heartbeat(jobId) {
  await updateJob(jobId, { locked_at: new Date().toISOString() });
}

export async function setMaterialStatus(materialId, status, error = null) {
  const { error: dbError } = await admin()
    .from("course_materials")
    .update({
      ai_status: status,
      ai_error: error,
      ai_updated_at: new Date().toISOString(),
    })
    .eq("id", materialId);
  check(dbError);
}

/** Writes one version of a material's chunks, replacing a half-written earlier attempt. */
export async function writeChunks({
  material,
  fileHash,
  model,
  chunks,
  vectors,
}) {
  const db = admin();
  const { error: clearError } = await db
    .from("course_chunks")
    .delete()
    .eq("material_id", material.id)
    .eq("file_hash", fileHash);
  check(clearError);

  const rows = chunks.map((chunk, i) => ({
    course_id: material.course_id,
    academy_id: material.courses.academy_id,
    material_id: material.id,
    file_hash: fileHash,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    embedding_text: chunk.embeddingText,
    search_text: chunk.searchText,
    embedding: toVectorLiteral(vectors[i]),
    embedding_model: model,
    page_start: chunk.pageStart,
    page_end: chunk.pageEnd,
    heading_path: chunk.headingPath,
    token_count: chunk.tokenCount,
    overlap_chars: chunk.overlapChars,
    language: chunk.language,
  }));

  for (let i = 0; i < rows.length; i += INSERT_BATCH) {
    const { error } = await db
      .from("course_chunks")
      .insert(rows.slice(i, i + INSERT_BATCH));
    check(error);
  }
}

export async function activateChunks(jobId, fileHash) {
  const { error } = await admin().rpc("activate_material_chunks", {
    p_job_id: jobId,
    p_file_hash: fileHash,
  });
  check(error);
}

/** Puts the job back in the queue (retry) or ends it, and mirrors that on the material. */
export async function finishJobWithError(
  job,
  { message, retry, materialStatus = "failed" },
) {
  await updateJob(job.id, {
    status: retry ? "queued" : "failed",
    last_error: message,
    locked_at: null,
    finished_at: retry ? null : new Date().toISOString(),
  });
  await setMaterialStatus(
    job.material_id,
    retry ? "queued" : materialStatus,
    retry ? null : message,
  );
}

/** Ends a job that has nothing to retry (unsupported type, AI switched off, no text). */
export async function cancelJob(job, { materialStatus, message = null }) {
  await updateJob(job.id, {
    status: "cancelled",
    last_error: message,
    locked_at: null,
    finished_at: new Date().toISOString(),
  });
  await setMaterialStatus(job.material_id, materialStatus, message);
}
