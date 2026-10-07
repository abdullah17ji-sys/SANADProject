import { describe, it, expect, vi } from "vitest";
import {
  createOpenRouterEmbeddings,
  backoffDelay,
  toVectorLiteral,
  EmbeddingError,
} from "@/lib/ai/embeddings";

const DIMS = 4;
const vec = (n) => Array.from({ length: DIMS }, (_, i) => n + i / 10);

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

/** Echoes one embedding per input, in shuffled order (the API may reorder `data`). */
function okFetch(calls) {
  return vi.fn(async (_url, init) => {
    const { input } = JSON.parse(init.body);
    calls?.push(input);
    const data = input
      .map((_, index) => ({ index, embedding: vec(index) }))
      .reverse();
    return jsonResponse(200, { data });
  });
}

const provider = (over = {}) =>
  createOpenRouterEmbeddings({
    apiKey: "k",
    baseUrl: "https://example.test/api/v1",
    model: "m",
    dimensions: DIMS,
    queryPrefix: "query: ",
    documentPrefix: "passage: ",
    batchSize: 2,
    sleep: async () => {},
    ...over,
  });

describe("EmbeddingProvider (OpenRouter)", () => {
  it("adds the passage prefix, batches, and restores input order", async () => {
    const calls = [];
    const p = provider({ fetchImpl: okFetch(calls) });
    const progress = [];
    const out = await p.embedDocuments(["a", "b", "c"], (done) =>
      progress.push(done),
    );
    expect(calls).toEqual([["passage: a", "passage: b"], ["passage: c"]]);
    expect(out).toEqual([vec(0), vec(1), vec(0)]);
    expect(progress).toEqual([2, 3]);
  });

  it("adds the query prefix for questions", async () => {
    const calls = [];
    await provider({ fetchImpl: okFetch(calls) }).embedQuery("ما هي الخلية؟");
    expect(calls).toEqual([["query: ما هي الخلية؟"]]);
  });

  it("sends the model and the API key", async () => {
    const fetchImpl = okFetch();
    await provider({ fetchImpl }).embedQuery("x");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://example.test/api/v1/embeddings");
    expect(init.headers.Authorization).toBe("Bearer k");
    expect(JSON.parse(init.body).model).toBe("m");
  });

  it("retries 429 and 5xx with backoff, then succeeds", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(429, {}, { "retry-after": "2" }))
      .mockResolvedValueOnce(jsonResponse(503, {}))
      .mockResolvedValueOnce(
        jsonResponse(200, { data: [{ index: 0, embedding: vec(0) }] }),
      );
    expect(await provider({ fetchImpl, sleep }).embedQuery("x")).toEqual(
      vec(0),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls[0][0]).toBe(2000); // honoured Retry-After
  });

  it("does not retry a daily quota 429 (it won't clear in seconds)", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi.fn(async () =>
      jsonResponse(429, {
        error: {
          message: "Rate limit exceeded: free-models-per-day. Add 10 credits",
          code: 429,
        },
      }),
    );
    const err = await provider({ fetchImpl, sleep })
      .embedQuery("x")
      .catch((e) => e);
    expect(err).toBeInstanceOf(EmbeddingError);
    expect(err.status).toBe(429);
    // Still retryable for the ingestion job (it is requeued and can be retried later).
    expect(err.retryable).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries network errors", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(
        jsonResponse(200, { data: [{ index: 0, embedding: vec(0) }] }),
      );
    expect(await provider({ fetchImpl }).embedQuery("x")).toEqual(vec(0));
  });

  it("gives up after maxRetries with a retryable error", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(500, { error: "down" }));
    const err = await provider({ fetchImpl, maxRetries: 2 })
      .embedQuery("x")
      .catch((e) => e);
    expect(err).toBeInstanceOf(EmbeddingError);
    expect(err.retryable).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("does not retry client errors (bad key, bad model)", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(401, { error: "no" }));
    const err = await provider({ fetchImpl })
      .embedQuery("x")
      .catch((e) => e);
    expect(err.status).toBe(401);
    expect(err.retryable).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects a dimension mismatch (would not fit the halfvec column)", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { data: [{ index: 0, embedding: [1, 2] }] }),
    );
    await expect(provider({ fetchImpl }).embedQuery("x")).rejects.toThrow(
      "returned 2 dimensions, expected 4",
    );
  });

  it("rejects a response with the wrong number of embeddings", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { data: [] }));
    await expect(provider({ fetchImpl }).embedQuery("x")).rejects.toThrow(
      "expected 1 embeddings, got 0",
    );
  });
});

describe("helpers", () => {
  it("backoff grows exponentially and is capped", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(backoffDelay(0)).toBe(500);
    expect(backoffDelay(3)).toBe(4000);
    expect(backoffDelay(20)).toBe(20000);
    expect(backoffDelay(0, "90")).toBe(60000);
  });

  it("formats a pgvector literal", () => {
    expect(toVectorLiteral([0.5, -1, 0])).toBe("[0.5,-1,0]");
  });
});
