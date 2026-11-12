import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createHash } from "node:crypto";
import { createWorld, match } from "./helpers";
import { makePdf } from "../fixtures/pdf";
import { createIngestionRepository } from "@/repositories/ingestion-repository";
import { processJob, runWorker } from "@/lib/ai/rag/ingest";
import { EmbeddingError } from "@/lib/ai/embeddings";

/**
 * FR72 ingestion end to end on the local stack: real Storage download, real chunk rows,
 * the real claim/activate functions, and retrieval through RLS as an enrolled student.
 * Only the embedding API is faked (no network, no quota).
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

const DIMS = 2048;
const BUCKET = "course-materials";
const config = {
  RAG_CHUNK_TOKENS: 60,
  RAG_CHUNK_OVERLAP: 0.15,
  maxAttempts: 3,
};
const sha = (data) => createHash("sha256").update(data).digest("hex");

function fakeEmbeddings({ fail } = {}) {
  const vector = new Array(DIMS).fill(0);
  vector[7] = 1;
  return {
    model: "fake-embed",
    dimensions: DIMS,
    calls: 0,
    async embedDocuments(texts) {
      this.calls++;
      if (fail) throw fail;
      return texts.map(() => vector);
    },
  };
}

const lines = (topic, n) =>
  Array.from(
    { length: n },
    (_, i) => `Line ${i + 1} about ${topic} explains one more detail.`,
  );

suite("RAG ingestion worker (FR72)", () => {
  let w;
  let repo;
  let student;

  async function upload(name, data) {
    const path = `${w.courseX.id}/${name}`;
    const { error } = await w.admin.storage
      .from(BUCKET)
      .upload(path, data, { contentType: "application/pdf", upsert: true });
    if (error) throw error;
    return path;
  }

  async function newMaterial(path, title = "Lecture.pdf") {
    const { data, error } = await w.admin
      .from("course_materials")
      .insert({ course_id: w.courseX.id, type: "pdf", file_url: path, title })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  /** What the course actions do (via scheduleIngestion); returns the new job row. */
  async function enqueue(material) {
    const out = await repo.enqueue(material.id);
    return out.queued ? read("material_ingestion_jobs", out.jobId) : null;
  }

  const read = async (table, id) =>
    (await w.admin.from(table).select("*").eq("id", id).single()).data;
  const chunksOf = async (materialId) =>
    (
      await w.admin
        .from("course_chunks")
        .select("file_hash, chunk_index, content, page_start, heading_path")
        .eq("material_id", materialId)
        .order("chunk_index")
    ).data;

  beforeAll(async () => {
    w = await createWorld(local);
    // config.toml declares the bucket, but `supabase start` only seeds it on a fresh volume.
    const { error } = await w.admin.storage.getBucket(BUCKET);
    if (error) await w.admin.storage.createBucket(BUCKET, { public: false });
    repo = createIngestionRepository(w.admin);
    student = await w.signIn("student-a");
  });

  afterAll(async () => {
    const { data } = await w.admin.storage.from(BUCKET).list(w.courseX.id);
    if (data?.length)
      await w.admin.storage
        .from(BUCKET)
        .remove(data.map((f) => `${w.courseX.id}/${f.name}`));
    await w.teardown();
  });

  it("ingests an uploaded PDF and makes it searchable for enrolled students", async () => {
    const pdf = makePdf([lines("photosynthesis", 8), lines("chlorophyll", 8)]);
    const material = await newMaterial(await upload("bio.pdf", pdf));
    const job = await enqueue(material);

    const out = await runWorker({ repo, embeddings: fakeEmbeddings(), config });
    expect(out.processed).toBeGreaterThanOrEqual(1);

    const m = await read("course_materials", material.id);
    expect(m).toMatchObject({
      ai_status: "ready",
      ai_error: null,
      ai_active_hash: sha(pdf),
    });
    expect(await read("material_ingestion_jobs", job.id)).toMatchObject({
      status: "ready",
      pages_total: 2,
      pages_done: 2,
      file_hash: sha(pdf),
    });

    const chunks = await chunksOf(material.id);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((c) => c.chunk_index)).toEqual(chunks.map((_, i) => i));
    expect(chunks.at(-1).page_start).toBe(2);

    const { data, error } = await match(student, w.courseX.id, {
      text: "chlorophyll",
    });
    expect(error).toBeNull();
    expect(data.some((r) => r.content.includes("chlorophyll"))).toBe(true);
  });

  it("keeps the old version searchable during a replace, then swaps it", async () => {
    const v1 = makePdf([lines("osmosis", 6)]);
    const material = await newMaterial(await upload("v1.pdf", v1));
    await enqueue(material);
    await runWorker({ repo, embeddings: fakeEmbeddings(), config });

    // FR10 replace: the row points at the new file, a new job is queued.
    const v2 = makePdf([lines("diffusion", 6)]);
    const path2 = await upload("v2.pdf", v2);
    await w.admin
      .from("course_materials")
      .update({ file_url: path2 })
      .eq("id", material.id);
    await enqueue(material);

    const before = await match(student, w.courseX.id, { text: "osmosis" });
    expect(before.data.some((r) => r.content.includes("osmosis"))).toBe(true);

    await runWorker({ repo, embeddings: fakeEmbeddings(), config });
    const hashes = new Set(
      (await chunksOf(material.id)).map((c) => c.file_hash),
    );
    expect([...hashes]).toEqual([sha(v2)]);
    const after = await match(student, w.courseX.id, {
      text: "osmosis diffusion",
    });
    expect(after.data.some((r) => r.content.includes("osmosis"))).toBe(false);
    expect(after.data.some((r) => r.content.includes("diffusion"))).toBe(true);
  });

  it("does not call the embedding API again for an unchanged file", async () => {
    const pdf = makePdf([lines("mitosis", 5)]);
    const material = await newMaterial(await upload("same.pdf", pdf));
    await enqueue(material);
    await runWorker({ repo, embeddings: fakeEmbeddings(), config });

    await enqueue(material); // e.g. AI switched off and on again
    const embeddings = fakeEmbeddings();
    await runWorker({ repo, embeddings, config });
    expect(embeddings.calls).toBe(0);
    expect((await read("course_materials", material.id)).ai_status).toBe(
      "ready",
    );
  });

  it("marks a PDF without a text layer needs_ocr and leaves nothing searchable", async () => {
    const material = await newMaterial(
      await upload("scan.pdf", makePdf([[], [], []])),
    );
    await enqueue(material);
    await runWorker({ repo, embeddings: fakeEmbeddings(), config });
    expect(await read("course_materials", material.id)).toMatchObject({
      ai_status: "needs_ocr",
      ai_active_hash: null,
    });
    expect(await chunksOf(material.id)).toEqual([]);
  });

  it("retries a provider outage, then fails while keeping the live version", async () => {
    const v1 = makePdf([lines("meiosis", 5)]);
    const material = await newMaterial(await upload("outage-v1.pdf", v1));
    await enqueue(material);
    await runWorker({ repo, embeddings: fakeEmbeddings(), config });

    const path2 = await upload(
      "outage-v2.pdf",
      makePdf([lines("genetics", 5)]),
    );
    await w.admin
      .from("course_materials")
      .update({ file_url: path2 })
      .eq("id", material.id);
    const job = await enqueue(material);

    const down = fakeEmbeddings({
      fail: new EmbeddingError("provider down", {
        status: 503,
        retryable: true,
      }),
    });
    for (let i = 0; i < 3; i++)
      await runWorker({ repo, embeddings: down, config });
    expect(await read("material_ingestion_jobs", job.id)).toMatchObject({
      status: "failed",
      attempts: 3,
      last_error: "embedding_failed",
    });
    const m = await read("course_materials", material.id);
    expect(m).toMatchObject({ ai_status: "failed", ai_active_hash: sha(v1) });
    expect(
      new Set((await chunksOf(material.id)).map((c) => c.file_hash)),
    ).toEqual(new Set([sha(v1)]));
  });

  it("a cancelled job cannot be finished or activated by its old worker", async () => {
    const material = await newMaterial(
      await upload("cancel.pdf", makePdf([lines("enzymes", 5)])),
    );
    await enqueue(material);
    const claimed = await repo.claimJob();
    expect(claimed.material_id).toBe(material.id);

    await enqueue(material); // a replace cancels the running job
    const result = await processJob(claimed, {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("lost");
    expect(
      (await read("course_materials", material.id)).ai_active_hash,
    ).toBeNull();
  });

  describe("enqueue", () => {
    const activeJobs = async (materialId) =>
      (
        await w.admin
          .from("material_ingestion_jobs")
          .select("id, status")
          .eq("material_id", materialId)
          .in("status", ["queued", "processing"])
      ).data;

    it("keeps exactly one active job per material and marks it queued", async () => {
      const material = await newMaterial(
        await upload("twice.pdf", makePdf([lines("cells", 3)])),
      );
      const first = await enqueue(material);
      const second = await enqueue(material);
      expect((await activeJobs(material.id)).map((j) => j.id)).toEqual([
        second.id,
      ]);
      expect((await read("material_ingestion_jobs", first.id)).status).toBe(
        "cancelled",
      );
      expect((await read("course_materials", material.id)).ai_status).toBe(
        "queued",
      );
      await w.admin
        .from("material_ingestion_jobs")
        .update({ status: "cancelled" })
        .eq("id", second.id);
    });

    it("does not queue a material with AI switched off", async () => {
      const material = await newMaterial(
        await upload("off.pdf", makePdf([lines("x", 3)])),
      );
      await w.admin
        .from("course_materials")
        .update({ ai_enabled: false })
        .eq("id", material.id);
      expect(await repo.enqueue(material.id)).toEqual({ queued: false });
      expect(await activeJobs(material.id)).toEqual([]);
    });

    it("marks a non-PDF material unsupported and drops the old PDF's chunks", async () => {
      const material = await newMaterial(
        await upload("was-pdf.pdf", makePdf([lines("x", 5)])),
      );
      await enqueue(material);
      await runWorker({ repo, embeddings: fakeEmbeddings(), config });
      expect((await chunksOf(material.id)).length).toBeGreaterThan(0);

      // replaced by a video
      await w.admin
        .from("course_materials")
        .update({
          type: "video",
          file_url: `${w.courseX.id}/clip.mp4`,
          mime_type: "video/mp4",
        })
        .eq("id", material.id);
      expect(await repo.enqueue(material.id)).toEqual({ queued: false });
      expect(await read("course_materials", material.id)).toMatchObject({
        ai_status: "unsupported",
        ai_active_hash: null,
      });
      expect(await chunksOf(material.id)).toEqual([]);
    });

    it("cancelActive cancels the running job (AI switched off)", async () => {
      const material = await newMaterial(
        await upload("cancel2.pdf", makePdf([lines("x", 3)])),
      );
      const job = await enqueue(material);
      await repo.cancelActive(material.id);
      expect((await read("material_ingestion_jobs", job.id)).status).toBe(
        "cancelled",
      );
    });

    it("enqueueOrphans queues materials stuck in 'queued' without a job", async () => {
      const material = await newMaterial(
        await upload("orphan.pdf", makePdf([lines("x", 3)])),
      );
      // a new material defaults to ai_status = 'queued'; no job was ever created
      expect(await activeJobs(material.id)).toEqual([]);
      expect(await repo.enqueueOrphans()).toBeGreaterThanOrEqual(1);
      expect(await activeJobs(material.id)).toHaveLength(1);
      expect(await repo.enqueueOrphans()).toBe(0);
    });

    it("enqueueOrphans also heals a material stuck in 'processing' with no job", async () => {
      const material = await newMaterial(
        await upload("stuck.pdf", makePdf([lines("x", 3)])),
      );
      await w.admin
        .from("course_materials")
        .update({ ai_status: "processing" })
        .eq("id", material.id);
      expect(await repo.enqueueOrphans()).toBeGreaterThanOrEqual(1);
      expect(await activeJobs(material.id)).toHaveLength(1);
      expect((await read("course_materials", material.id)).ai_status).toBe(
        "queued",
      );
    });

    it("a cancelled job's late markProcessing cannot flip a switched-off material", async () => {
      const material = await newMaterial(
        await upload("late.pdf", makePdf([lines("x", 3)])),
      );
      await w.admin
        .from("course_materials")
        .update({ ai_enabled: false, ai_status: "disabled" })
        .eq("id", material.id);
      await repo.markProcessing(material.id);
      expect((await read("course_materials", material.id)).ai_status).toBe(
        "disabled",
      );
    });
  });
});
