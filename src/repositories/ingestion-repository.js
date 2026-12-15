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

  const repo = {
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
          "id, course_id, title, type, mime_type, file_url, ai_enabled, ai_active_hash, courses!inner(title, academy_id)",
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
        mimeType: data.mime_type,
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

    /** Never overwrites a material switched off meanwhile ("disabled" must stay). */
    async markProcessing(materialId) {
      const { error } = await admin
        .from("course_materials")
        .update({
          ai_status: "processing",
          ai_error: null,
          ai_updated_at: nowIso(),
        })
        .eq("id", materialId)
        .eq("ai_enabled", true);
      check(error, "course_materials");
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
      // The error shows the instructor a "paused" badge with Retry (see aiBadge).
      await updateMaterial(job.material_id, {
        ai_status: "queued",
        ai_error: trimError(error),
      });
    },

    /**
     * Queues (re-)ingestion of a material. The CALLER must have authorized the user.
     * One active job per material: an older queued/processing job is cancelled (its worker
     * stops at its next heartbeat). Returns { queued: false } when there is nothing to do.
     * @returns {Promise<{ queued: boolean, jobId?: string | null }>}
     */
    async enqueue(materialId) {
      const { data: m, error } = await admin
        .from("course_materials")
        .select("id, course_id, type, mime_type, file_url, ai_enabled")
        .eq("id", materialId)
        .maybeSingle();
      check(error, "course_materials");
      if (!m) return { queued: false };

      await cancelActive(materialId);
      if (!m.ai_enabled) {
        await updateMaterial(materialId, {
          ai_status: "disabled",
          ai_error: null,
        });
        return { queued: false };
      }
      if (
        !hasExtractor({
          type: m.type,
          mimeType: m.mime_type,
          fileUrl: m.file_url,
        })
      ) {
        // e.g. a PDF replaced by a video: its old chunks describe a file that is gone.
        await updateMaterial(materialId, {
          ai_status: "unsupported",
          ai_error: "no_extractor",
          ai_active_hash: null,
        });
        const { error: deleteError } = await admin
          .from("course_chunks")
          .delete()
          .eq("material_id", materialId);
        check(deleteError, "course_chunks delete");
        return { queued: false };
      }

      const { data: job, error: insertError } = await admin
        .from("material_ingestion_jobs")
        .insert({ material_id: m.id, course_id: m.course_id })
        .select("id")
        .single();
      // 23505: a concurrent enqueue won the one-active-job index; that job will do.
      if (insertError?.code === "23505") return { queued: true, jobId: null };
      check(insertError, "material_ingestion_jobs insert");
      await updateMaterial(materialId, { ai_status: "queued", ai_error: null });
      return { queued: true, jobId: job.id };
    },

    cancelActive,

    /**
     * Safety net for the worker route: materials left 'queued' or 'processing' without
     * an active job (an enqueue that failed after an upload, a worker that died between
     * its job update and its material update) get a new job. Returns how many.
     */
    async enqueueOrphans(limit = 100) {
      const { data: queued, error } = await admin
        .from("course_materials")
        .select("id")
        .eq("ai_enabled", true)
        .in("ai_status", ["queued", "processing"])
        .limit(limit);
      check(error, "course_materials");
      if (!queued?.length) return 0;

      const ids = queued.map((m) => m.id);
      const { data: active, error: activeError } = await admin
        .from("material_ingestion_jobs")
        .select("material_id")
        .in("material_id", ids)
        .in("status", ["queued", "processing"]);
      check(activeError, "material_ingestion_jobs");
      const busy = new Set(active.map((j) => j.material_id));

      let count = 0;
      for (const id of ids.filter((id) => !busy.has(id))) {
        if ((await repo.enqueue(id)).queued) count++;
      }
      return count;
    },

    /**
     * Gives materials that failed only because the embedding provider failed (quota, outage,
     * a bad key since fixed) another go, so nobody has to press Retry. Bounded: a material
     * waits `cooldownMinutes` after its last failure and is left alone after
     * `maxFailedJobs` failed jobs, so a permanent fault can't loop forever. Other failures
     * (unreadable file, no text) are never retried here. Returns how many were queued.
     */
    async enqueueRetryableFailures({
      cooldownMinutes = 15,
      maxFailedJobs = 6,
      limit = 50,
    } = {}) {
      const { data: failed, error } = await admin
        .from("course_materials")
        .select("id")
        .eq("ai_enabled", true)
        .eq("ai_status", "failed")
        .eq("ai_error", "embedding_failed")
        .limit(limit);
      check(error, "course_materials");
      if (!failed?.length) return 0;

      const ids = failed.map((m) => m.id);
      const { data: jobs, error: jobsError } = await admin
        .from("material_ingestion_jobs")
        .select("material_id, status, finished_at")
        .in("material_id", ids)
        .in("status", ["queued", "processing", "failed"]);
      check(jobsError, "material_ingestion_jobs");

      const cutoff = Date.now() - cooldownMinutes * 60_000;
      const stats = new Map();
      for (const job of jobs ?? []) {
        const s = stats.get(job.material_id) ?? {
          failed: 0,
          last: 0,
          busy: false,
        };
        if (job.status === "failed") {
          s.failed++;
          s.last = Math.max(s.last, Date.parse(job.finished_at) || 0);
        } else {
          s.busy = true;
        }
        stats.set(job.material_id, s);
      }

      let count = 0;
      for (const id of ids) {
        const s = stats.get(id) ?? { failed: 0, last: 0, busy: false };
        if (s.busy || s.failed >= maxFailedJobs || s.last > cutoff) continue;
        if ((await repo.enqueue(id)).queued) count++;
      }
      return count;
    },
  };
  return repo;

  async function cancelActive(materialId) {
    const { error } = await admin
      .from("material_ingestion_jobs")
      .update({ status: "cancelled", finished_at: nowIso(), locked_at: null })
      .eq("material_id", materialId)
      .in("status", ["queued", "processing"]);
    check(error, "material_ingestion_jobs cancel");
  }
}

const PPTX_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/**
 * Whether a material may hold a PDF or a PPTX. Instructors can label a PDF "document" in
 * the upload form, so the MIME type and file name count too; the worker then checks the
 * real bytes. Old binary .ppt, Keynote and other "presentation" files have no extractor.
 * @param {{ type: string, mimeType?: string | null, fileUrl?: string | null }} material
 */
export function hasExtractor({ type, mimeType, fileUrl }) {
  return (
    type === "pdf" ||
    mimeType === "application/pdf" ||
    mimeType === PPTX_MIME ||
    /\.(pdf|pptx)$/i.test(fileUrl ?? "")
  );
}
