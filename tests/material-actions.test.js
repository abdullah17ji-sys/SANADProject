import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  recordMaterialAction,
  reorderMaterialsAction,
  replaceMaterialAction,
} from "@/app/dashboard/courses/actions";
import {
  addMaterial,
  discardUpload,
  reorderMaterials,
  replaceMaterial,
} from "@/repositories/course-repository";
import { MAX_UPLOAD_BYTES } from "@/lib/courses/validation";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ai/rag/trigger", () => ({
  scheduleIngestion: vi.fn(),
  cancelIngestion: vi.fn(),
}));
vi.mock("@/repositories/course-repository", () => ({
  createAcademy: vi.fn(),
  setAcademyVisibility: vi.fn(),
  createCourse: vi.fn(),
  updateCourse: vi.fn(),
  setCourseStatus: vi.fn(),
  deleteCourse: vi.fn(),
  deleteMaterial: vi.fn(),
  addMaterial: vi.fn(),
  discardUpload: vi.fn(),
  reorderMaterials: vi.fn(),
  replaceMaterial: vi.fn(),
}));

const COURSE = "22222222-2222-4222-8222-222222222222";
const A = "33333333-3333-4333-8333-333333333333";
const B = "44444444-4444-4444-8444-444444444444";
const upload = {
  courseId: COURSE,
  path: `${COURSE}/file.pdf`,
  fileName: "file.pdf",
  title: "  Custom title  ",
  type: "document",
  size: 12,
  mimeType: "application/pdf",
};

beforeEach(() => {
  vi.clearAllMocks();
  addMaterial.mockResolvedValue({ ok: true });
  reorderMaterials.mockResolvedValue({ ok: true });
  replaceMaterial.mockResolvedValue({ ok: true });
});

describe("recording reviewed materials", () => {
  it("passes the trimmed chosen title and overridden type independently of MIME", async () => {
    expect(await recordMaterialAction(upload)).toEqual({ ok: true });
    expect(addMaterial).toHaveBeenCalledWith({
      courseId: COURSE,
      path: upload.path,
      title: "Custom title",
      type: "document",
      sizeBytes: 12,
      mimeType: "application/pdf",
    });
  });

  it.each([
    { title: "" },
    { title: "  " },
    { title: "x".repeat(201) },
    { type: "audio" },
    { title: undefined },
    { type: undefined },
    { size: MAX_UPLOAD_BYTES + 1 },
  ])(
    "rejects invalid metadata before repository insertion: %j",
    async (override) => {
      expect(await recordMaterialAction({ ...upload, ...override })).toEqual({
        error: "invalid",
      });
      expect(addMaterial).not.toHaveBeenCalled();
      expect(discardUpload).toHaveBeenCalledWith(COURSE, upload.path);
    },
  );

  it("accepts the exact 50 MiB boundary", async () => {
    expect(
      await recordMaterialAction({ ...upload, size: MAX_UPLOAD_BYTES }),
    ).toEqual({ ok: true });
  });

  it("preserves cleanup and authorization error propagation", async () => {
    addMaterial.mockResolvedValue({ ok: false, reason: "forbidden" });
    expect(await recordMaterialAction(upload)).toEqual({ error: "forbidden" });
    expect(discardUpload).toHaveBeenCalledWith(COURSE, upload.path);
  });
});

describe("existing reorder and replacement contracts", () => {
  it("forwards the complete ordered ID list and propagates stale failures", async () => {
    expect(await reorderMaterialsAction(COURSE, [B, A])).toEqual({ ok: true });
    expect(reorderMaterials).toHaveBeenCalledWith(COURSE, [B, A]);
    reorderMaterials.mockResolvedValue({ ok: false, reason: "stale" });
    expect(await reorderMaterialsAction(COURSE, [A, B])).toEqual({
      error: "stale",
    });
  });

  it("rejects malformed reorder IDs before data access", async () => {
    expect(await reorderMaterialsAction(COURSE, ["bad"])).toEqual({
      error: "invalid",
    });
    expect(reorderMaterials).not.toHaveBeenCalled();
  });

  it("infers replacement type and forwards file metadata without changing title or identity", async () => {
    expect(
      await replaceMaterialAction({
        ...upload,
        materialId: A,
        fileName: "clip.MOV",
        mimeType: "",
        path: `${COURSE}/new.mov`,
      }),
    ).toEqual({ ok: true });
    expect(replaceMaterial).toHaveBeenCalledWith({
      materialId: A,
      path: `${COURSE}/new.mov`,
      type: "video",
      sizeBytes: 12,
      mimeType: "",
    });
  });
});
