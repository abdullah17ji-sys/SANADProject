import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  recordMaterialAction,
  replaceMaterialAction,
  setMaterialAiAction,
  retryMaterialAiAction,
} from "@/app/dashboard/courses/actions";
import {
  addMaterial,
  replaceMaterial,
  setMaterialAiEnabled,
  getOwnMaterial,
} from "@/repositories/course-repository";
import { scheduleIngestion, cancelIngestion } from "@/lib/ai/rag/trigger";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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
  setMaterialAiEnabled: vi.fn(),
  getOwnMaterial: vi.fn(),
}));
vi.mock("@/lib/ai/rag/trigger", () => ({
  scheduleIngestion: vi.fn(),
  cancelIngestion: vi.fn(),
}));

const COURSE = "22222222-2222-4222-8222-222222222222";
const MATERIAL = "33333333-3333-4333-8333-333333333333";
const upload = {
  courseId: COURSE,
  path: `${COURSE}/file.pdf`,
  fileName: "file.pdf",
  title: "Notes",
  type: "pdf",
  size: 12,
  mimeType: "application/pdf",
};

beforeEach(() => {
  vi.clearAllMocks();
  addMaterial.mockResolvedValue({ ok: true, id: MATERIAL });
  replaceMaterial.mockResolvedValue({ ok: true, courseId: COURSE });
  setMaterialAiEnabled.mockResolvedValue({ ok: true, courseId: COURSE });
  getOwnMaterial.mockResolvedValue({ ok: true, courseId: COURSE });
});

describe("AI ingestion triggers (FR72)", () => {
  it("queues ingestion for a newly recorded material", async () => {
    expect(await recordMaterialAction(upload)).toEqual({ ok: true });
    expect(scheduleIngestion).toHaveBeenCalledWith(MATERIAL);
  });

  it("does not queue anything when recording failed", async () => {
    addMaterial.mockResolvedValue({ ok: false, reason: "forbidden" });
    await recordMaterialAction(upload);
    expect(scheduleIngestion).not.toHaveBeenCalled();
  });

  it("re-queues ingestion when a file is replaced (FR10)", async () => {
    expect(
      await replaceMaterialAction({ ...upload, materialId: MATERIAL }),
    ).toEqual({ ok: true });
    expect(scheduleIngestion).toHaveBeenCalledWith(MATERIAL);
  });

  it("does not queue anything when the replace was rejected", async () => {
    replaceMaterial.mockResolvedValue({ ok: false, reason: "not_found" });
    await replaceMaterialAction({ ...upload, materialId: MATERIAL });
    expect(scheduleIngestion).not.toHaveBeenCalled();
  });
});

describe("setMaterialAiAction", () => {
  it("switching off saves the flag under the caller's session, then cancels the job", async () => {
    expect(await setMaterialAiAction(MATERIAL, false)).toEqual({ ok: true });
    expect(setMaterialAiEnabled).toHaveBeenCalledWith(MATERIAL, false);
    expect(cancelIngestion).toHaveBeenCalledWith(MATERIAL);
    expect(scheduleIngestion).not.toHaveBeenCalled();
  });

  it("switching on queues ingestion", async () => {
    expect(await setMaterialAiAction(MATERIAL, true)).toEqual({ ok: true });
    expect(setMaterialAiEnabled).toHaveBeenCalledWith(MATERIAL, true);
    expect(scheduleIngestion).toHaveBeenCalledWith(MATERIAL);
  });

  it.each([
    ["not-a-uuid", true],
    [MATERIAL, "yes"],
    [MATERIAL, undefined],
  ])("rejects invalid input %j before any data access", async (id, enabled) => {
    expect(await setMaterialAiAction(id, enabled)).toEqual({
      error: "invalid",
    });
    expect(setMaterialAiEnabled).not.toHaveBeenCalled();
  });

  it("never touches the queue for a material the caller does not own", async () => {
    setMaterialAiEnabled.mockResolvedValue({ ok: false, reason: "not_found" });
    expect(await setMaterialAiAction(MATERIAL, true)).toEqual({
      error: "not_found",
    });
    expect(scheduleIngestion).not.toHaveBeenCalled();
    expect(cancelIngestion).not.toHaveBeenCalled();
  });
});

describe("retryMaterialAiAction", () => {
  it("re-queues an owned material", async () => {
    expect(await retryMaterialAiAction(MATERIAL)).toEqual({ ok: true });
    expect(getOwnMaterial).toHaveBeenCalledWith(MATERIAL);
    expect(scheduleIngestion).toHaveBeenCalledWith(MATERIAL);
  });

  it("refuses a material the caller does not own", async () => {
    getOwnMaterial.mockResolvedValue({ ok: false, reason: "not_found" });
    expect(await retryMaterialAiAction(MATERIAL)).toEqual({
      error: "not_found",
    });
    expect(scheduleIngestion).not.toHaveBeenCalled();
  });

  it("rejects a malformed id", async () => {
    expect(await retryMaterialAiAction("x")).toEqual({ error: "invalid" });
    expect(getOwnMaterial).not.toHaveBeenCalled();
  });
});
