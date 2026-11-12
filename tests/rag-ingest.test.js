import { describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import { processJob, runWorker, JobLostError } from "@/lib/ai/rag/ingest";
import { EmbeddingError } from "@/lib/ai/embeddings";
import { makePdf, zipBytes } from "./fixtures/pdf";
import { buildPptx, para, shape, slideXml } from "./fixtures/pptx";

const DIMS = 4;
const config = {
  RAG_CHUNK_TOKENS: 40,
  RAG_CHUNK_OVERLAP: 0.15,
  maxAttempts: 3,
};

const sentence = (i) =>
  `Fact ${i}: mitochondria convert glucose into energy for the cell.`;
const pdf = makePdf([
  [sentence(1), sentence(2), sentence(3)],
  [sentence(4), sentence(5), sentence(6)],
]);
const sha = (data) => createHash("sha256").update(data).digest("hex");

function fakeEmbeddings({ fail } = {}) {
  return {
    model: "fake-embed",
    dimensions: DIMS,
    embedDocuments: vi.fn(async (texts, onBatch) => {
      if (fail) throw fail;
      onBatch?.(texts.length);
      return texts.map((_, i) => [i, 0, 0, 1]);
    }),
    embedQuery: vi.fn(),
  };
}

/** In-memory stand-in for ingestion-repository.js. */
function fakeRepo({
  material = {},
  file = pdf,
  jobs,
  existingHashes = [],
} = {}) {
  const queue = jobs ?? [{ id: "job-1", material_id: "mat-1", attempts: 1 }];
  const repo = {
    material: {
      id: "mat-1",
      courseId: "course-1",
      academyId: "academy-1",
      courseTitle: "Biology 101",
      title: "Cells.pdf",
      type: "pdf",
      fileUrl: "course-1/cells.pdf",
      aiEnabled: true,
      activeHash: null,
      ...material,
    },
    rows: [],
    calls: [],
    claimJob: vi.fn(async () => queue.shift() ?? null),
    getMaterial: vi.fn(async () => repo.material),
    download: vi.fn(async () => file),
    markProcessing: vi.fn(async () => repo.calls.push("processing")),
    heartbeat: vi.fn(async () => {}),
    hasChunks: vi.fn(async (_, hash) => existingHashes.includes(hash)),
    upsertChunks: vi.fn(async (rows) => repo.rows.push(...rows)),
    deleteChunksFrom: vi.fn(async () => {}),
    activate: vi.fn(async () => repo.calls.push("activate")),
    finish: vi.fn(async () => {}),
    requeue: vi.fn(async () => {}),
  };
  return repo;
}

describe("processJob", () => {
  it("extracts, chunks, embeds, stores rows and activates the file hash", async () => {
    const repo = fakeRepo();
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });

    expect(result).toEqual({ status: "ready", chunks: repo.rows.length });
    expect(repo.download).toHaveBeenCalledWith("course-1/cells.pdf");
    expect(repo.calls).toEqual(["processing", "activate"]);
    expect(repo.activate).toHaveBeenCalledWith("job-1", sha(pdf));

    expect(repo.rows.length).toBeGreaterThan(1);
    const [row] = repo.rows;
    expect(row).toMatchObject({
      course_id: "course-1",
      academy_id: "academy-1",
      material_id: "mat-1",
      file_hash: sha(pdf),
      chunk_index: 0,
      embedding: "[0,0,0,1]",
      embedding_model: "fake-embed",
      page_start: 1,
      language: "en",
    });
    expect(row.embedding_text).toMatch(
      /^Course: Biology 101\nMaterial: Cells\n\n/,
    );
    expect(row.search_text).toBe(row.search_text.toLowerCase());
    expect(repo.rows.map((r) => r.chunk_index)).toEqual(
      repo.rows.map((_, i) => i),
    );
    // stale rows of an earlier, longer attempt with the same hash are removed
    expect(repo.deleteChunksFrom).toHaveBeenCalledWith(
      "mat-1",
      sha(pdf),
      repo.rows.length,
    );
  });

  it("reports progress: pages while extracting, then the chunk total", async () => {
    const repo = fakeRepo();
    await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    const progress = repo.heartbeat.mock.calls.map(([, p]) => p);
    expect(progress).toContainEqual({ pagesDone: 2, pagesTotal: 2 });
    expect(progress.at(-1)).toMatchObject({ chunksTotal: repo.rows.length });
  });

  it("does not re-embed an unchanged file whose chunks already exist", async () => {
    const repo = fakeRepo({
      material: { activeHash: sha(pdf) },
      existingHashes: [sha(pdf)],
    });
    const embeddings = fakeEmbeddings();
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings,
      config,
    });
    expect(result.status).toBe("ready");
    expect(embeddings.embedDocuments).not.toHaveBeenCalled();
    expect(repo.activate).toHaveBeenCalledWith("job-1", sha(pdf));
  });

  it("cancels the job when AI extraction was switched off", async () => {
    const repo = fakeRepo({ material: { aiEnabled: false } });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("cancelled");
    expect(repo.download).not.toHaveBeenCalled();
    expect(repo.finish).toHaveBeenCalledWith(
      expect.objectContaining({ id: "job-1" }),
      {
        jobStatus: "cancelled",
        materialStatus: "disabled",
        error: null,
        clearChunks: false,
      },
    );
  });

  it("cancels the job when the material no longer exists", async () => {
    const repo = fakeRepo();
    repo.getMaterial.mockResolvedValue(null);
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("cancelled");
  });

  it("marks materials that are neither PDF nor PPTX unsupported without downloading", async () => {
    const repo = fakeRepo({
      material: { type: "video", mimeType: "video/mp4", fileUrl: "c/clip.mp4" },
    });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("unsupported");
    expect(repo.download).not.toHaveBeenCalled();
  });

  it("processes a PDF the instructor labelled as another type", async () => {
    const repo = fakeRepo({
      material: { type: "document", mimeType: "application/pdf" },
    });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("ready");
  });

  it("ingests a PPTX: one page per slide, slide titles as headings", async () => {
    const file = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(
          shape("title", para("Mitochondria")),
          shape(null, para("Mitochondria make ATP for the cell.")),
        ),
      },
      {
        file: "slide2.xml",
        xml: slideXml(
          shape("title", para("Ribosomes")),
          shape(null, para("Ribosomes build proteins from RNA.")),
        ),
      },
    ]);
    const repo = fakeRepo({
      file,
      material: {
        title: "Cells deck",
        type: "presentation",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        fileUrl: "course-1/cells.pptx",
      },
    });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("ready");
    expect(repo.rows[0].heading_path).toEqual(["Mitochondria"]);
    expect(repo.rows[0].page_start).toBe(1);
    expect(repo.rows.at(-1).page_end).toBe(2);
    expect(repo.rows.map((r) => r.content).join(" ")).toContain(
      "Ribosomes build proteins",
    );
  });

  it("ingests a PPTX that was renamed to .pdf", async () => {
    const file = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(
          shape("title", para("Routing")),
          shape(null, para("Routers forward packets.")),
        ),
      },
    ]);
    const repo = fakeRepo({ file });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("ready");
  });

  it("marks an old binary .ppt unsupported without downloading", async () => {
    const repo = fakeRepo({
      material: {
        type: "presentation",
        mimeType: "application/vnd.ms-powerpoint",
        fileUrl: "c/old.ppt",
      },
    });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("unsupported");
    expect(repo.download).not.toHaveBeenCalled();
  });

  it("marks a zip that is not a presentation unsupported (not_pdf) and clears its chunks", async () => {
    const repo = fakeRepo({ file: zipBytes() });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("unsupported");
    expect(repo.finish).toHaveBeenCalledWith(expect.anything(), {
      jobStatus: "failed",
      materialStatus: "unsupported",
      error: "not_pdf",
      clearChunks: true,
    });
  });

  it("marks a scanned PDF needs_ocr", async () => {
    const repo = fakeRepo({ file: makePdf([[], [], []]) });
    const embeddings = fakeEmbeddings();
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings,
      config,
    });
    expect(result.status).toBe("needs_ocr");
    expect(embeddings.embedDocuments).not.toHaveBeenCalled();
    expect(repo.finish).toHaveBeenCalledWith(expect.anything(), {
      jobStatus: "failed",
      materialStatus: "needs_ocr",
      error: "needs_ocr",
      clearChunks: true,
    });
  });

  it("fails a corrupt PDF without retrying", async () => {
    const repo = fakeRepo({
      file: new TextEncoder().encode("%PDF-1.4 garbage"),
    });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("failed");
    expect(repo.requeue).not.toHaveBeenCalled();
    expect(repo.finish).toHaveBeenCalledWith(expect.anything(), {
      jobStatus: "failed",
      materialStatus: "failed",
      error: "corrupt_pdf",
      clearChunks: false,
    });
  });

  it("requeues a job after a retryable failure while attempts remain", async () => {
    const repo = fakeRepo();
    const embeddings = fakeEmbeddings({
      fail: new EmbeddingError("rate limited", {
        status: 429,
        retryable: true,
      }),
    });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings,
      config,
    });
    // Only a short code is stored: job rows are readable by enrolled students.
    expect(result).toEqual({ status: "retry", error: "embedding_failed" });
    expect(repo.requeue).toHaveBeenCalledWith(
      expect.objectContaining({ id: "job-1" }),
      "embedding_failed",
    );
    expect(repo.activate).not.toHaveBeenCalled();
  });

  it("fails for good after the last attempt, keeping the previous live version", async () => {
    const repo = fakeRepo({
      jobs: [{ id: "job-1", material_id: "mat-1", attempts: 3 }],
    });
    const embeddings = fakeEmbeddings({ fail: new Error("boom") });
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings,
      config,
    });
    expect(result.status).toBe("failed");
    expect(repo.finish).toHaveBeenCalledWith(expect.anything(), {
      jobStatus: "failed",
      materialStatus: "failed",
      error: "internal_error",
      clearChunks: false,
    });
  });

  it("fails a file larger than the upload limit without parsing it", async () => {
    const repo = fakeRepo();
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config: { ...config, maxFileBytes: 10 },
    });
    expect(result.status).toBe("failed");
    expect(repo.finish).toHaveBeenCalledWith(expect.anything(), {
      jobStatus: "failed",
      materialStatus: "failed",
      error: "too_large",
      clearChunks: false,
    });
  });

  it("fails a PDF over the page limit without retrying", async () => {
    const repo = fakeRepo();
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config: { ...config, maxPages: 1 },
    });
    expect(result.status).toBe("failed");
    expect(repo.finish).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ error: "too_many_pages" }),
    );
  });

  it("stops quietly when the job was taken away (cancelled or reclaimed)", async () => {
    const repo = fakeRepo();
    repo.heartbeat.mockRejectedValue(new JobLostError("job-1"));
    const result = await processJob(await repo.claimJob(), {
      repo,
      embeddings: fakeEmbeddings(),
      config,
    });
    expect(result.status).toBe("lost");
    // checked before touching the material, so a cancelled job can't mark it "processing"
    expect(repo.markProcessing).not.toHaveBeenCalled();
    expect(repo.activate).not.toHaveBeenCalled();
    expect(repo.finish).not.toHaveBeenCalled();
    expect(repo.requeue).not.toHaveBeenCalled();
  });
});

describe("runWorker", () => {
  const job = (n) => ({ id: `job-${n}`, material_id: "mat-1", attempts: 1 });

  it("processes jobs until the queue is empty", async () => {
    const repo = fakeRepo({ jobs: [job(1), job(2)] });
    const out = await runWorker({ repo, embeddings: fakeEmbeddings(), config });
    expect(out).toEqual({ processed: 2 });
    expect(repo.claimJob).toHaveBeenCalledTimes(3);
  });

  it("stops after maxJobs", async () => {
    const repo = fakeRepo({ jobs: [job(1), job(2), job(3)] });
    const out = await runWorker({
      repo,
      embeddings: fakeEmbeddings(),
      config,
      maxJobs: 2,
    });
    expect(out.processed).toBe(2);
  });

  it("stops at the deadline", async () => {
    let t = 0;
    const repo = fakeRepo({ jobs: [job(1), job(2)] });
    repo.activate.mockImplementation(async () => {
      t += 1000;
    });
    const out = await runWorker({
      repo,
      embeddings: fakeEmbeddings(),
      config,
      deadlineMs: 500,
      now: () => t,
    });
    expect(out.processed).toBe(1);
  });

  it("stops after a retryable failure instead of hammering the provider", async () => {
    const repo = fakeRepo({ jobs: [job(1), job(2)] });
    const embeddings = fakeEmbeddings({
      fail: new EmbeddingError("down", { status: 503, retryable: true }),
    });
    const out = await runWorker({ repo, embeddings, config });
    expect(out.processed).toBe(1);
    expect(repo.claimJob).toHaveBeenCalledTimes(1);
  });
});
