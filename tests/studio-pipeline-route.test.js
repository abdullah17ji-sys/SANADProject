import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/repositories/studio-repository", () => ({
  studioSession: vi.fn(),
  getStudioProject: vi.fn(),
}));
vi.mock("@/lib/studio/config", () => ({ hasOpenRouter: vi.fn(), hasElevenLabs: () => false }));
vi.mock("@/lib/studio/pipeline/jobs", () => ({
  createPipelineJob: vi.fn(),
  expireStalePipelineJobs: vi.fn(async () => ({ ok: true })),
  getLatestPipelineJob: vi.fn(),
  getPipelineJob: vi.fn(),
  cancelPipelineJob: vi.fn(),
}));
vi.mock("@/lib/studio/pipeline/run", () => ({ runPipelineJob: vi.fn() }));

import { GET, POST, maxDuration } from "@/app/api/studio/pipeline/route";
import { POST as CANCEL } from "@/app/api/studio/pipeline/cancel/route";
import { getStudioProject, studioSession } from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import {
  cancelPipelineJob,
  createPipelineJob,
  getLatestPipelineJob,
  getPipelineJob,
} from "@/lib/studio/pipeline/jobs";
import { runPipelineJob } from "@/lib/studio/pipeline/run";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const JOB = "22222222-2222-4222-8222-222222222222";

const post = (body, headers = {}) =>
  new Request("http://localhost:6060/api/studio/pipeline", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:6060", ...headers },
    body: JSON.stringify(body),
  });

async function events(response) {
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim())
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
}

beforeEach(() => {
  studioSession.mockResolvedValue({ user: { id: "u1" } });
  getStudioProject.mockResolvedValue({ id: PROJECT, stage: "idea" });
  hasOpenRouter.mockReturnValue(true);
  getLatestPipelineJob.mockResolvedValue(null);
  createPipelineJob.mockResolvedValue({ ok: true, job: { id: JOB } });
  runPipelineJob.mockImplementation(async ({ emit }) => {
    emit({ type: "job", jobId: JOB, progress: 0 });
    emit({ type: "end", status: "succeeded", progress: 100 });
  });
});

describe("POST /api/studio/pipeline", () => {
  it("allows long runs", () => {
    expect(maxDuration).toBe(800);
  });

  it("streams the run as NDJSON with full default options", async () => {
    const res = await POST(post({ projectId: PROJECT }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    expect(res.headers.get("x-studio-job")).toBe(JOB);
    expect((await events(res)).map((e) => e.type)).toEqual(["job", "end"]);

    const call = runPipelineJob.mock.calls[0][0];
    expect(call).toMatchObject({ projectId: PROJECT, jobId: JOB });
    expect(call.options.include).toEqual({
      content: true,
      quizzes: true,
      storyboard: true,
      narration: true,
      finalExam: true,
    });
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects bad input, strangers and cross-site requests", async () => {
    expect((await POST(post({ projectId: "nope" }))).status).toBe(400);
    expect((await POST(post({ projectId: PROJECT }, { origin: "https://evil.example" }))).status).toBe(403);
    studioSession.mockResolvedValueOnce(null);
    expect((await POST(post({ projectId: PROJECT }))).status).toBe(401);
    getStudioProject.mockResolvedValueOnce(null);
    expect((await POST(post({ projectId: PROJECT }))).status).toBe(404);
    expect(runPipelineJob).not.toHaveBeenCalled();
  });

  it("refuses without an OpenRouter key", async () => {
    hasOpenRouter.mockReturnValue(false);
    const res = await POST(post({ projectId: PROJECT }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "not_configured" });
    expect(createPipelineJob).not.toHaveBeenCalled();
  });

  it("refuses a second run while one is active", async () => {
    getLatestPipelineJob.mockResolvedValue({ id: JOB, status: "running", updatedAt: new Date().toISOString() });
    const res = await POST(post({ projectId: PROJECT }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "busy", jobId: JOB });
  });

  it("refuses published projects", async () => {
    getStudioProject.mockResolvedValue({ id: PROJECT, stage: "published" });
    expect((await POST(post({ projectId: PROJECT }))).status).toBe(409);
  });

  it("cancels the run when the client goes away", async () => {
    let seen;
    runPipelineJob.mockImplementation(
      ({ signal }) =>
        new Promise((resolve) => {
          seen = signal;
          signal.addEventListener("abort", resolve);
        }),
    );
    const res = await POST(post({ projectId: PROJECT }));
    await res.body.cancel();
    expect(seen.aborted).toBe(true);
  });
});

describe("GET /api/studio/pipeline", () => {
  it("returns the latest job with its display status", async () => {
    getLatestPipelineJob.mockResolvedValue({
      id: JOB,
      status: "running",
      updatedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });
    const res = await GET(new Request(`http://localhost/api/studio/pipeline?projectId=${PROJECT}`));
    expect(await res.json()).toMatchObject({ ok: true, job: { displayStatus: "interrupted", active: false } });
  });
});

describe("POST /api/studio/pipeline/cancel", () => {
  const cancel = (body) =>
    CANCEL(
      new Request("http://localhost/api/studio/pipeline/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  it("cancels the project's running job", async () => {
    getPipelineJob.mockResolvedValue({ id: JOB, projectId: PROJECT, status: "running" });
    cancelPipelineJob.mockResolvedValue({ ok: true, job: { id: JOB, status: "cancelled" } });
    const res = await cancel({ projectId: PROJECT, jobId: JOB });
    expect(await res.json()).toMatchObject({ ok: true, job: { status: "cancelled" } });
  });

  it("will not touch another project's job", async () => {
    getPipelineJob.mockResolvedValue({ id: JOB, projectId: "33333333-3333-4333-8333-333333333333" });
    expect((await cancel({ projectId: PROJECT, jobId: JOB })).status).toBe(404);
    expect(cancelPipelineJob).not.toHaveBeenCalled();
  });

  it("reports an already finished job", async () => {
    getPipelineJob.mockResolvedValue({ id: JOB, projectId: PROJECT, status: "succeeded" });
    cancelPipelineJob.mockResolvedValue({ ok: false, reason: "invalid", job: { id: JOB, status: "succeeded" } });
    expect(await (await cancel({ projectId: PROJECT, jobId: JOB })).json()).toMatchObject({
      ok: true,
      alreadyFinished: true,
    });
  });
});
