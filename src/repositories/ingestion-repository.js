import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Data access for the ingestion worker (FR72). Uses the SERVICE-ROLE client: the worker
 * runs without a user session and writes course_chunks / material_ingestion_jobs, which no
 * client role may write. Server-only; never import it from a component or a user-facing
 * repository. Callers authorize users BEFORE enqueueing (see course actions).
 *
 * Errors are thrown (the worker decides retry vs fail). Job updates are guarded by
 * (status = 'processing', attempts = the claimed attempt), so a worker whose job was
 * cancelled or reclaimed can't overwrite the newer state; it gets a JobLostError.
 */

const BUCKET = "course-materials";
const STALE_AFTER = "10 minutes";
const MAX_ERROR_CHARS = 500;

export class JobLostError extends Error {
  /** @param {string} jobId */
  constructor(jobId) {
    super(`ingestion job ${jobId} was cancelled or reclaimed`);
    this.name = "JobLostError";
  }
}

const nowIso = () => new Date().toISOString();
const trimError = (error) =>
  error == null ? null : String(error).slice(0, MAX_ERROR_CHARS);

function check(error, what) {
  if (error) throw new Error(`${what}: ${error.message}`);
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} [admin]
 * @param {{ maxAttempts?: number }} [options]
 */
export function createIngestionRepository(
  admin = createAdminClient(),
  { maxAttempts = 3 } = {},
) {
  /** Updates the job only while this worker still owns the claimed attempt. */
  async function updateOwnJob(job, patch) {
    const { data, error } = await admin
      .from("material_ingestion_jobs")
      .update(patch)
      .eq("id", job.id)
      .eq("status", "processing")
      .eq("attempts", job.attempts)
      .select("id");
    check(error, "material_ingestion_jobs");
    if (!data?.length) throw new JobLostError(job.id);
  }

  async function updateMaterial(materialId, patch) {
    const { error } = await admin
      .from("course_materials")
      .update({ ...patch, ai_updated_at: nowIso() })
      .eq("id", materialId);
    check(error, "course_materials");
  }

  return {
    async claimJob() {
      const { data, error } = await admin.rpc("claim_ingestion_job", {
        p_stale_after: STALE_AFTER,
        p_max_attempts: maxAttempts,
      });
      check(error, "claim_ingestion_job");
      return data?.[0] ?? null;
    },

    async getMaterial(materialId) {
      const { data, error } = await admin
        .from("course_materials")
        .select(
          "id, course_id, title, type, file_url, ai_enabled, ai_active_hash, courses!inner(title, academy_id)",
        )
        .eq("id", materialId)
        .maybeSingle();
      check(error, "course_materials");
      if (!data) return null;
      return {
        id: data.id,
        courseId: data.course_id,
        academyId: data.courses.academy_id,
        courseTitle: data.courses.title,
        title: data.title,
        type: data.type,
        fileUrl: data.file_url,
        aiEnabled: data.ai_enabled,
        activeHash: data.ai_active_hash,
      };
    },

    /** @returns {Promise<Uint8Array>} */
    async download(path) {
      const { data, error } = await admin.storage.from(BUCKET).download(path);
      check(error, "storage download");
      return new Uint8Array(await data.arrayBuffer());
    },

    async markProcessing(materialId) {
      await updateMaterial(materialId, {
        ai_status: "processing",
        ai_error: null,
      });
    },

    /** Refreshes the lock (so the job isn't reclaimed as stale) and records progress. */
    async heartbeat(job, { pagesDone, pagesTotal, chunksTotal }) {
      await updateOwnJob(job, {
        locked_at: nowIso(),
        pages_done: pagesDone,
        pages_total: pagesTotal,
        ...(chunksTotal != null && { chunks_total: chunksTotal }),
      });
    },

    async hasChunks(materialId, fileHash) {
      const { data, error } = await admin
        .from("course_chunks")
        .select("id")
        .eq("material_id", materialId)
        .eq("file_hash", fileHash)
        .limit(1);
      check(error, "course_chunks");
      return Boolean(data?.length);
    },

    /** Idempotent: a retried attempt overwrites the rows it wrote before. */
    async upsertChunks(rows) {
      const { error } = await admin
        .from("course_chunks")
        .upsert(rows, { onConflict: "material_id,file_hash,chunk_index" });
      check(error, "course_chunks upsert");
    },

    /** Removes rows left by an earlier attempt that produced more chunks. */
    async deleteChunksFrom(materialId, fileHash, fromIndex) {
      const { error } = await admin
        .from("course_chunks")
        .delete()
        .eq("material_id", materialId)
        .eq("file_hash", fileHash)
        .gte("chunk_index", fromIndex);
      check(error, "course_chunks delete");
    },

    /** Atomic swap to the new version (activate_material_chunks). */
    async activate(jobId, fileHash) {
      const { error } = await admin.rpc("activate_material_chunks", {
        p_job_id: jobId,
        p_file_hash: fileHash,
      });
      if (error?.message?.includes("is not processing"))
        throw new JobLostError(jobId);
      check(error, "activate_material_chunks");
    },

    /**
     * Ends a job without activating a new version.
     * clearChunks: the file has no usable text (not a PDF, scanned) -> remove every
     * version. Otherwise only the rows of unfinished attempts are removed and the live
     * version, if any, stays searchable.
     */
    async finish(job, { jobStatus, materialStatus, error, clearChunks }) {
      await updateOwnJob(job, {
        status: jobStatus,
        last_error: trimError(error),
        finished_at: nowIso(),
        locked_at: null,
      });
      if (materialStatus)
        await updateMaterial(job.material_id, {
          ai_status: materialStatus,
          ai_error: trimError(error),
          ...(clearChunks && { ai_active_hash: null }),
        });

      const { data: material, error: readError } = await admin
        .from("course_materials")
        .select("ai_active_hash")
        .eq("id", job.material_id)
        .maybeSingle();
      check(readError, "course_materials");
      let remove = admin
        .from("course_chunks")
        .delete()
        .eq("material_id", job.material_id);
      if (!clearChunks && material?.ai_active_hash)
        remove = remove.neq("file_hash", material.ai_active_hash);
      const { error: deleteError } = await remove;
      check(deleteError, "course_chunks delete");
    },

    /** Puts the job back in the queue; claim_ingestion_job fails it after maxAttempts. */
    async requeue(job, error) {
      await updateOwnJob(job, {
        status: "queued",
        last_error: trimError(error),
        locked_at: null,
      });
      await updateMaterial(job.material_id, { ai_status: "queued" });
    },
  };
}
