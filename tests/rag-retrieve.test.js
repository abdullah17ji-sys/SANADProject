import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/repositories/rag-repository", () => ({
  getCourseAccess: vi.fn(),
  getMaterialAccess: vi.fn(),
  matchCourseChunks: vi.fn(),
  listLiveMaterialChunks: vi.fn(),
  listMaterialAiStatus: vi.fn(),
}));
const embedQuery = vi.fn();
vi.mock("@/lib/ai/embeddings", () => ({
  getEmbeddingProvider: () => ({ embedQuery }),
  toVectorLiteral: (v) => `[${v.join(",")}]`,
}));
vi.mock("@/lib/ai/config", () => ({
  getAiConfig: () => ({ RAG_TOP_K: 8, RAG_CONTEXT_TOKENS: 3000 }),
}));

import {
  retrieve,
  getCourseContext,
  getMaterialSections,
  getCourseIngestionStatus,
  formatContext,
  buildSections,
} from "@/lib/ai/rag/retrieve";
import { RagAccessError } from "@/lib/ai/rag/types";
import {
  getCourseAccess,
  getMaterialAccess,
  matchCourseChunks,
  listLiveMaterialChunks,
  listMaterialAiStatus,
} from "@/repositories/rag-repository";

const COURSE = "22222222-2222-4222-8222-222222222222";
const MATERIAL = "33333333-3333-4333-8333-333333333333";
const supabase = { tag: "caller-client" };
const granted = (status = "published", role = "student") => ({
  ok: true,
  supabase,
  user: { id: "u1" },
  role,
  course: { id: COURSE, title: "Biology", status, academyId: "a1" },
});
const row = (over = {}) => ({
  id: "c1",
  material_id: MATERIAL,
  material_title: "Cells.pdf",
  chunk_index: 0,
  content: "The mitochondria produces ATP.",
  page_start: 3,
  page_end: 3,
  heading_path: ["Chapter 1"],
  language: "en",
  vector_score: 0.8,
  text_score: null,
  rrf_score: 0.0164,
  ...over,
});

const reasonOf = async (promise) => {
  try {
    await promise;
    return "resolved";
  } catch (e) {
    expect(e).toBeInstanceOf(RagAccessError);
    return e.reason;
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  embedQuery.mockResolvedValue([0.1, 0.2]);
  getCourseAccess.mockResolvedValue(granted());
  matchCourseChunks.mockResolvedValue({ ok: true, rows: [row()] });
});

describe("retrieve() authorization (checked before any chunk is read)", () => {
  it.each(["unauthenticated", "forbidden", "not_found"])(
    "rejects with %s and never searches",
    async (reason) => {
      getCourseAccess.mockResolvedValue({ ok: false, reason });
      expect(await reasonOf(retrieve({ courseId: COURSE, query: "atp" }))).toBe(
        reason,
      );
      expect(matchCourseChunks).not.toHaveBeenCalled();
      expect(embedQuery).not.toHaveBeenCalled();
    },
  );

  it("rejects archived courses", async () => {
    getCourseAccess.mockResolvedValue(granted("archived"));
    expect(await reasonOf(retrieve({ courseId: COURSE, query: "atp" }))).toBe(
      "archived",
    );
    expect(matchCourseChunks).not.toHaveBeenCalled();
  });

  it.each([
    [{ courseId: "not-a-uuid", query: "atp" }],
    [{ courseId: COURSE, query: "   " }],
    [{ courseId: COURSE, query: "x", k: 0 }],
    [{ courseId: COURSE, query: "x", k: 51 }],
    [{ courseId: COURSE, query: "x", materialIds: ["nope"] }],
  ])("rejects invalid input %j before authorization", async (params) => {
    expect(await reasonOf(retrieve(params))).toBe("invalid");
    expect(getCourseAccess).not.toHaveBeenCalled();
  });
});

describe("retrieve() search", () => {
  it("searches with the caller's own client, the normalized query and the embedding", async () => {
    const result = await retrieve({
      courseId: COURSE,
      query: "What is the role of the ATP?",
      materialIds: [MATERIAL],
    });
    expect(matchCourseChunks).toHaveBeenCalledWith(supabase, {
      courseId: COURSE,
      embedding: "[0.1,0.2]",
      queryText: "role atp",
      k: 8,
      materialIds: [MATERIAL],
    });
    expect(result).toEqual([
      {
        id: "c1",
        materialId: MATERIAL,
        materialTitle: "Cells.pdf",
        chunkIndex: 0,
        content: "The mitochondria produces ATP.",
        pageStart: 3,
        pageEnd: 3,
        headingPath: ["Chapter 1"],
        language: "en",
        score: 0.0164,
        vectorScore: 0.8,
        textScore: null,
      },
    ]);
  });

  it("degrades to keyword-only search when the embedding provider fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    embedQuery.mockRejectedValue(new Error("429"));
    await retrieve({ courseId: COURSE, query: "atp" });
    expect(matchCourseChunks.mock.calls[0][1].embedding).toBeNull();
  });

  it("surfaces database errors instead of returning an empty result", async () => {
    matchCourseChunks.mockResolvedValue({
      ok: false,
      reason: "unknown",
      error: { message: "boom" },
    });
    await expect(retrieve({ courseId: COURSE, query: "atp" })).rejects.toThrow(
      "boom",
    );
  });
});

describe("formatContext / getCourseContext", () => {
  const chunk = (id, content, extra = {}) => ({
    id,
    materialId: MATERIAL,
    materialTitle: "Cells.pdf",
    chunkIndex: 0,
    content,
    pageStart: 2,
    pageEnd: 3,
    headingPath: ["Ch 1", "Mitochondria"],
    language: "en",
    score: 1,
    vectorScore: 1,
    textScore: 1,
    ...extra,
  });

  it("numbers blocks and citations identically", () => {
    const { context, citations } = formatContext(
      [chunk("a", "First."), chunk("b", "Second.", { pageEnd: 2 })],
      1000,
    );
    expect(context).toBe(
      "[1] Material: Cells.pdf | pp. 2-3 | Section: Ch 1 > Mitochondria\nFirst.\n\n" +
        "[2] Material: Cells.pdf | p. 2 | Section: Ch 1 > Mitochondria\nSecond.",
    );
    expect(citations.map((c) => [c.index, c.chunkId])).toEqual([
      [1, "a"],
      [2, "b"],
    ]);
  });

  it("stops at the token budget but always keeps the best chunk", () => {
    const long = "word ".repeat(400);
    const result = formatContext([chunk("a", long), chunk("b", "short")], 50);
    expect(result.citations.map((c) => c.chunkId)).toEqual(["a"]);
  });

  it("getCourseContext validates maxTokens", async () => {
    expect(
      await reasonOf(getCourseContext(COURSE, "atp", { maxTokens: 5 })),
    ).toBe("invalid");
    const ctx = await getCourseContext(COURSE, "atp");
    expect(ctx.citations).toHaveLength(1);
  });
});

describe("getMaterialSections (coverage, in order)", () => {
  it("authorizes via the material's course and rejects archived courses", async () => {
    getMaterialAccess.mockResolvedValue({ ok: false, reason: "not_found" });
    expect(await reasonOf(getMaterialSections(MATERIAL))).toBe("not_found");
    getMaterialAccess.mockResolvedValue(granted("archived"));
    expect(await reasonOf(getMaterialSections(MATERIAL))).toBe("archived");
    expect(listLiveMaterialChunks).not.toHaveBeenCalled();
  });

  it("groups consecutive chunks by heading and removes the overlap", async () => {
    getMaterialAccess.mockResolvedValue(granted());
    listLiveMaterialChunks.mockResolvedValue({
      ok: true,
      chunks: [
        {
          id: "1",
          chunk_index: 0,
          content: "Intro text.",
          overlap_chars: 0,
          page_start: 1,
          page_end: 1,
          heading_path: [],
          token_count: 3,
        },
        {
          id: "2",
          chunk_index: 1,
          content: "Cells are small. They divide.",
          overlap_chars: 0,
          page_start: 2,
          page_end: 2,
          heading_path: ["Cells"],
          token_count: 6,
        },
        {
          id: "3",
          chunk_index: 2,
          content: "They divide. By mitosis.",
          overlap_chars: 12,
          page_start: 2,
          page_end: 3,
          heading_path: ["Cells"],
          token_count: 5,
        },
      ],
    });
    const sections = await getMaterialSections(MATERIAL);
    expect(listLiveMaterialChunks).toHaveBeenCalledWith(supabase, MATERIAL);
    expect(
      sections.map((s) => [
        s.title,
        s.pageStart,
        s.pageEnd,
        s.chunks.length,
        s.tokenCount,
      ]),
    ).toEqual([
      ["", 1, 1, 1, 3],
      ["Cells", 2, 3, 2, 11],
    ]);
    expect(sections[1].text).toBe("Cells are small. They divide.\nBy mitosis.");
  });

  it("buildSections keeps a heading that returns later as a separate section", () => {
    const s = buildSections([
      { id: "1", chunk_index: 0, content: "a", heading_path: ["A"] },
      { id: "2", chunk_index: 1, content: "b", heading_path: ["B"] },
      { id: "3", chunk_index: 2, content: "c", heading_path: ["A"] },
    ]);
    expect(s.map((x) => x.title)).toEqual(["A", "B", "A"]);
  });
});

describe("getCourseIngestionStatus", () => {
  it("counts only AI-enabled materials and reports live searchability during a replace", async () => {
    listMaterialAiStatus.mockResolvedValue({
      ok: true,
      materials: [
        {
          id: "m1",
          title: "A",
          type: "pdf",
          file_url: "c/a.pdf",
          ai_enabled: true,
          ai_status: "processing",
          ai_error: null,
          ai_active_hash: "old",
          ai_updated_at: "t",
        },
        {
          id: "m2",
          title: "",
          type: "pdf",
          file_url: "c/b.pdf",
          ai_enabled: true,
          ai_status: "queued",
          ai_error: null,
          ai_active_hash: null,
          ai_updated_at: "t",
        },
        {
          id: "m3",
          title: "C",
          type: "video",
          file_url: "c/c.mp4",
          ai_enabled: false,
          ai_status: "disabled",
          ai_error: null,
          ai_active_hash: null,
          ai_updated_at: "t",
        },
      ],
      jobs: [
        {
          material_id: "m1",
          pages_done: 4,
          pages_total: 10,
          chunks_total: null,
        },
      ],
    });
    const status = await getCourseIngestionStatus(COURSE);
    expect(status.ready).toBe(1);
    expect(status.total).toBe(2);
    expect(status.materials[0]).toMatchObject({
      searchable: true,
      progress: { pagesDone: 4, pagesTotal: 10, chunksTotal: null },
    });
    expect(status.materials[1]).toMatchObject({
      title: "b.pdf",
      searchable: false,
      progress: null,
    });
  });

  it("allows archived courses (read-only info)", async () => {
    getCourseAccess.mockResolvedValue(granted("archived"));
    listMaterialAiStatus.mockResolvedValue({
      ok: true,
      materials: [],
      jobs: [],
    });
    expect(await getCourseIngestionStatus(COURSE)).toEqual({
      ready: 0,
      total: 0,
      materials: [],
    });
  });
});
