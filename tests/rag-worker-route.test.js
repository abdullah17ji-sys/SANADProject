import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/rag/worker/route";
import { createIngestionRepository } from "@/repositories/ingestion-repository";
import { runWorker } from "@/lib/ai/rag/ingest";

vi.mock("@/lib/ai/rag/ingest", () => ({ runWorker: vi.fn() }));
vi.mock("@/repositories/ingestion-repository", () => ({
  createIngestionRepository: vi.fn(),
}));

const SECRET = "s".repeat(32);
const repo = { enqueueOrphans: vi.fn(), enqueueRetryableFailures: vi.fn() };
const request = (auth) =>
  new Request("http://localhost/api/rag/worker", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAG_WORKER_SECRET", SECRET);
  createIngestionRepository.mockReturnValue(repo);
  repo.enqueueOrphans.mockResolvedValue(2);
  repo.enqueueRetryableFailures.mockResolvedValue(1);
  runWorker.mockResolvedValue({ processed: 3 });
});
afterEach(() => vi.unstubAllEnvs());

describe("/api/rag/worker", () => {
  it("is disabled (404) when no secret is configured", async () => {
    vi.stubEnv("RAG_WORKER_SECRET", "");
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(404);
    expect(runWorker).not.toHaveBeenCalled();
  });

  it.each([undefined, "Bearer wrong", `Basic ${SECRET}`, `Bearer ${SECRET}x`])(
    "rejects a missing or wrong secret (%s)",
    async (auth) => {
      const res = await POST(request(auth));
      expect(res.status).toBe(401);
      expect(runWorker).not.toHaveBeenCalled();
    },
  );

  it("re-queues orphans, retries embedding failures, runs the worker and reports counts", async () => {
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ requeued: 2, retried: 1, processed: 3 });
    expect(repo.enqueueOrphans).toHaveBeenCalled();
    expect(repo.enqueueRetryableFailures).toHaveBeenCalled();
    expect(runWorker).toHaveBeenCalledWith(expect.objectContaining({ repo }));
  });

  it("accepts GET with the same secret (cron schedulers send GET)", async () => {
    const res = await GET(
      new Request("http://localhost/api/rag/worker", {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(res.status).toBe(200);
  });

  it("returns 500 without details when the worker crashes", async () => {
    runWorker.mockRejectedValue(new Error("secret db detail"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret db detail");
  });
});
