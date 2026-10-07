import { beforeEach, describe, expect, it, vi } from "vitest";
import { after } from "next/server";
import { scheduleIngestion, cancelIngestion } from "@/lib/ai/rag/trigger";
import { createIngestionRepository } from "@/repositories/ingestion-repository";
import { runWorker } from "@/lib/ai/rag/ingest";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/ai/rag/ingest", () => ({ runWorker: vi.fn() }));
vi.mock("@/repositories/ingestion-repository", () => ({
  createIngestionRepository: vi.fn(),
}));

const repo = { enqueue: vi.fn(), cancelActive: vi.fn() };
const MATERIAL = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  vi.clearAllMocks();
  createIngestionRepository.mockReturnValue(repo);
  repo.enqueue.mockResolvedValue({ queued: true });
  runWorker.mockResolvedValue({ processed: 1 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("scheduleIngestion", () => {
  it("enqueues the material now and runs the worker after the response", async () => {
    await scheduleIngestion(MATERIAL);
    expect(repo.enqueue).toHaveBeenCalledWith(MATERIAL);
    expect(after).toHaveBeenCalledTimes(1);
    expect(runWorker).not.toHaveBeenCalled();
    await after.mock.calls[0][0]();
    expect(runWorker).toHaveBeenCalled();
  });

  it("does not start the worker when nothing was queued (AI off, unsupported type)", async () => {
    repo.enqueue.mockResolvedValue({ queued: false });
    await scheduleIngestion(MATERIAL);
    expect(after).not.toHaveBeenCalled();
  });

  it("never breaks the upload when the queue is unavailable", async () => {
    repo.enqueue.mockRejectedValue(new Error("db down"));
    await expect(scheduleIngestion(MATERIAL)).resolves.toBeUndefined();
    expect(after).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("swallows and logs worker errors (they surface on the material status instead)", async () => {
    runWorker.mockRejectedValue(new Error("no api key"));
    await scheduleIngestion(MATERIAL);
    await expect(after.mock.calls[0][0]()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});

describe("cancelIngestion", () => {
  it("cancels the material's active job", async () => {
    await cancelIngestion(MATERIAL);
    expect(repo.cancelActive).toHaveBeenCalledWith(MATERIAL);
  });

  it("logs instead of throwing", async () => {
    repo.cancelActive.mockRejectedValue(new Error("db down"));
    await expect(cancelIngestion(MATERIAL)).resolves.toBeUndefined();
  });
});
