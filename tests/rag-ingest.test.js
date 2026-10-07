import { describe, it, expect, vi } from "vitest";
import { processJob, runIngestion } from "@/lib/ai/rag/ingest";
import { prepareChunks } from "@/lib/ai/rag/prepare";
import { PptxError } from "@/lib/ai/rag/extract/pptx";

vi.mock("@/repositories/ingestion-repository", () => ({}));
vi.mock("@/lib/ai/embeddings", () => ({ getEmbeddingProvider: vi.fn() }));
vi.mock("@/lib/ai/config", () => ({ getAiConfig: vi.fn() }));

const job = { id: "job-1", material_id: "mat-1", attempts: 1 };
const material = {
  id: "mat-1",
  course_id: "course-1",
  title: "Cells.pptx",
  file_url: "course-1/cells.pptx",
  ai_enabled: true,
  courses: { title: "Biology", academy_id: "acad-1" },
};
const pages = [
  {
    number: 1,
    title: "Cells",
    text: "Cells\nThe cell is the basic unit of life.",
  },
  { number: 2, title: "", text: "Mitochondria make ATP for the cell." },
];

function makeDeps(overrides = {}) {
  const repo = {
    getJobMaterial: vi.fn().mockResolvedValue(material),
    setMaterialStatus: vi.fn(),
    downloadMaterial: vi.fn().mockResolvedValue(Buffer.from("pptx-bytes")),
    updateJob: vi.fn(),
    heartbeat: vi.fn(),
    writeChunks: vi.fn(),
    activateChunks: vi.fn(),
    finishJobWithError: vi.fn(),
    cancelJob: vi.fn(),
    claimJob: vi.fn(),
    ...overrides.repo,
  };
  return {
    repo,
    extractPptx: vi.fn().mockResolvedValue({ pages, slideCount: pages.length }),
    getEmbeddings: () => ({
      model: "test-model",
      embedDocuments: vi.fn(async (texts) => texts.map(() => [0.1, 0.2])),
    }),
    getChunking: () => ({ maxTokens: 500, overlap: 0.15 }),
    ...overrides.deps,
  };
}

describe("prepareChunks", () => {
  it("adds a contextual header to the embedded text, not to the content", () => {
    const [chunk] = prepareChunks([pages[0]], {
      courseTitle: "Biology",
      materialTitle: "Cells.pptx",
    });
    expect(chunk.embeddingText).toBe(
      "Course: Biology | Material: Cells.pptx | Slide 1 | Section: Cells\n\n" +
        chunk.content,
    );
    expect(chunk.content.startsWith("Course:")).toBe(false);
    expect(chunk.headingPath).toEqual(["Cells"]);
  });

  it("labels merged slides as a range", () => {
    const [chunk] = prepareChunks(pages, {
      courseTitle: "B",
      materialTitle: "M",
    });
    expect(chunk.embeddingText).toContain("Slides 1-2");
  });
});

describe("processJob", () => {
  it("extracts, embeds, stores and activates the chunks", async () => {
    const deps = makeDeps();
    await processJob(job, deps);

    expect(deps.extractPptx).toHaveBeenCalledOnce();
    const args = deps.repo.writeChunks.mock.calls[0][0];
    expect(args.model).toBe("test-model");
    expect(args.chunks.length).toBe(args.vectors.length);
    expect(args.fileHash).toMatch(/^[0-9a-f]{64}$/);
    expect(deps.repo.activateChunks).toHaveBeenCalledWith(
      "job-1",
      args.fileHash,
    );
    expect(deps.repo.finishJobWithError).not.toHaveBeenCalled();
  });

  it("cancels as unsupported for files without an extractor", async () => {
    const deps = makeDeps({
      repo: {
        getJobMaterial: vi
          .fn()
          .mockResolvedValue({ ...material, file_url: "c/a.mp4" }),
      },
    });
    await processJob(job, deps);
    expect(deps.repo.cancelJob).toHaveBeenCalledWith(job, {
      materialStatus: "unsupported",
      message: "no_extractor",
    });
    expect(deps.repo.writeChunks).not.toHaveBeenCalled();
  });

  it("does nothing when AI is switched off for the material", async () => {
    const deps = makeDeps({
      repo: {
        getJobMaterial: vi
          .fn()
          .mockResolvedValue({ ...material, ai_enabled: false }),
      },
    });
    await processJob(job, deps);
    expect(deps.repo.cancelJob).toHaveBeenCalledWith(job, {
      materialStatus: "disabled",
    });
    expect(deps.repo.downloadMaterial).not.toHaveBeenCalled();
  });

  it("marks a deck with no text as needs_ocr", async () => {
    const deps = makeDeps({
      deps: {
        extractPptx: vi
          .fn()
          .mockResolvedValue({
            pages: [{ number: 1, title: "", text: "" }],
            slideCount: 1,
          }),
      },
    });
    await processJob(job, deps);
    expect(deps.repo.cancelJob).toHaveBeenCalledWith(job, {
      materialStatus: "needs_ocr",
      message: "no_text",
    });
  });

  it("requeues a transient failure while attempts remain", async () => {
    const deps = makeDeps({
      repo: {
        downloadMaterial: vi.fn().mockRejectedValue(new Error("network down")),
      },
    });
    await processJob(job, deps);
    expect(deps.repo.finishJobWithError).toHaveBeenCalledWith(job, {
      message: "network down",
      retry: true,
    });
  });

  it("fails for good after the last attempt", async () => {
    const deps = makeDeps({
      repo: {
        downloadMaterial: vi.fn().mockRejectedValue(new Error("network down")),
      },
    });
    await processJob({ ...job, attempts: 3 }, deps);
    expect(deps.repo.finishJobWithError.mock.calls[0][1].retry).toBe(false);
  });

  it("does not retry a corrupt file", async () => {
    const deps = makeDeps({
      deps: {
        extractPptx: vi
          .fn()
          .mockRejectedValue(new PptxError("invalid", "bad zip")),
      },
    });
    await processJob(job, deps);
    expect(deps.repo.finishJobWithError.mock.calls[0][1].retry).toBe(false);
  });
});

describe("runIngestion", () => {
  it("processes jobs until the queue is empty or the limit is reached", async () => {
    const deps = makeDeps();
    deps.repo.claimJob
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce({ ...job, id: "job-2" })
      .mockResolvedValue(null);
    expect(await runIngestion({ maxJobs: 5 }, deps)).toBe(2);

    deps.repo.claimJob.mockReset().mockResolvedValue(job);
    expect(await runIngestion({ maxJobs: 1 }, deps)).toBe(1);
  });
});
