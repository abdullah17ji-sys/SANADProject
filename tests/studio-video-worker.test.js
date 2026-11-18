import { describe, it, expect, vi } from "vitest";
import { writeFile } from "node:fs/promises";

vi.mock("@remotion/bundler", () => ({ bundle: vi.fn(async () => "/tmp/bundle") }));
vi.mock("@remotion/renderer", () => ({
  makeCancelSignal: () => ({ cancelSignal: () => {}, cancel: vi.fn() }),
  selectComposition: vi.fn(async ({ inputProps }) => ({
    id: "LessonVideo",
    durationInFrames: 300,
    fps: inputProps.fps,
    width: inputProps.width,
    height: inputProps.height,
  })),
  renderMedia: vi.fn(async ({ onProgress, outputLocation }) => {
    onProgress({ progress: 0.5, stitchStage: "encoding" });
    await writeFile(outputLocation, "fake-mp4");
  }),
}));

import { parseEnv, loadEnvFiles } from "../scripts/studio-render/env.mjs";
import {
  claimNextJob,
  createProgressReporter,
  loadRenderInputs,
  reportProgress,
} from "../scripts/studio-render/jobs.mjs";
import { renderJob, getBundle } from "../scripts/studio-render/render.mjs";
import { bundle } from "@remotion/bundler";
import { renderMedia } from "@remotion/renderer";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const LESSON = "22222222-2222-4222-8222-222222222222";
const JOB = "33333333-3333-4333-8333-333333333333";

/** Chainable fake supabase: per-table result queues, recorded ops. */
function fakeSupabase(tables = {}) {
  const calls = [];
  const queues = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, [...v]]));
  const from = (table) => {
    const log = { table, ops: [] };
    calls.push(log);
    const next = () => (queues[table]?.length ? queues[table].shift() : { data: null, error: null });
    const builder = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") {
            const res = next();
            return (resolve) => resolve(res);
          }
          if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(next());
          return (...args) => {
            log.ops.push([prop, ...args]);
            return builder;
          };
        },
      },
    );
    return builder;
  };
  const bucket = {
    createSignedUrls: vi.fn(async (paths) => ({
      data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}` })),
      error: null,
    })),
    upload: vi.fn(async () => ({ data: {}, error: null })),
    remove: vi.fn(async () => ({ data: {}, error: null })),
  };
  return { from, storage: { from: () => bucket }, calls, bucket };
}

const opsOf = (sb, table, op) =>
  sb.calls.filter((c) => c.table === table).flatMap((c) => c.ops.filter(([o]) => o === op));

describe("parseEnv", () => {
  it("parses quotes, export, comments and ignores junk", () => {
    const env = parseEnv(
      [
        "# comment",
        "A=1",
        "export B = two",
        'C="quoted # not comment"',
        "D='single'",
        "E=value # trailing",
        'F="line\\nbreak"',
        "not a line",
        "",
      ].join("\r\n"),
    );
    expect(env).toEqual({
      A: "1",
      B: "two",
      C: "quoted # not comment",
      D: "single",
      E: "value",
      F: "line\nbreak",
    });
  });

  it("does not override variables that are already set", () => {
    const env = { A: "keep" };
    expect(loadEnvFiles(["/definitely/missing/.env"], env)).toEqual([]);
    expect(env).toEqual({ A: "keep" });
  });
});

describe("claimNextJob", () => {
  it("claims with a status-guarded update and skips jobs another worker won", async () => {
    const sb = fakeSupabase({
      studio_jobs: [
        { data: [{ id: "a" }, { id: "b" }], error: null },
        { data: null, error: null }, // "a" was taken by someone else
        { data: { id: "b", project_id: PROJECT, lesson_id: LESSON, status: "running" }, error: null },
      ],
    });
    const job = await claimNextJob(sb);
    expect(job.id).toBe("b");
    const eqs = opsOf(sb, "studio_jobs", "eq");
    expect(eqs).toContainEqual(["eq", "status", "queued"]);
    expect(eqs).toContainEqual(["eq", "id", "a"]);
    expect(opsOf(sb, "studio_jobs", "update")[0][1]).toMatchObject({ status: "running", progress: 0 });
  });

  it("returns null when the queue is empty", async () => {
    const sb = fakeSupabase({ studio_jobs: [{ data: [], error: null }] });
    expect(await claimNextJob(sb)).toBeNull();
  });
});

describe("progress reporting", () => {
  it("reportProgress is false once the job is no longer running", async () => {
    const sb = fakeSupabase({ studio_jobs: [{ data: null, error: null }] });
    expect(await reportProgress(sb, JOB, { progress: 40 })).toBe(false);
    expect(opsOf(sb, "studio_jobs", "eq")).toContainEqual(["eq", "status", "running"]);
  });

  it("throttles writes and calls onStopped when cancelled", async () => {
    let now = 0;
    const onStopped = vi.fn();
    const sb = fakeSupabase({
      studio_jobs: [
        { data: { id: JOB }, error: null },
        { data: null, error: null },
      ],
    });
    const report = createProgressReporter(sb, JOB, { clock: () => now, onStopped, intervalMs: 2000, minStep: 5 });
    report(10);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    report(11); // < 2s and < 5 points: skipped
    expect(opsOf(sb, "studio_jobs", "update")).toHaveLength(1);
    now = 2500;
    report(12);
    await new Promise((r) => setTimeout(r, 0));
    expect(opsOf(sb, "studio_jobs", "update")).toHaveLength(2);
    expect(onStopped).toHaveBeenCalledTimes(1);
  });
});

describe("loadRenderInputs", () => {
  it("rejects a lesson from another project", async () => {
    const sb = fakeSupabase({
      studio_lessons: [{ data: { id: LESSON, project_id: "other", storyboard_status: "ready" }, error: null }],
    });
    await expect(loadRenderInputs(sb, { project_id: PROJECT, lesson_id: LESSON })).rejects.toThrow(
      "Lesson not found",
    );
  });

  it("rejects a storyboard that is not ready", async () => {
    const sb = fakeSupabase({
      studio_lessons: [
        { data: { id: LESSON, project_id: PROJECT, storyboard_status: "generating", storyboard: null }, error: null },
      ],
    });
    await expect(loadRenderInputs(sb, { project_id: PROJECT, lesson_id: LESSON })).rejects.toThrow(/not ready/);
  });
});

describe("renderJob", () => {
  const storyboard = {
    title: "Loops",
    scenes: [
      { id: "s1", type: "title", narration: "Hi", durationHintSec: 4 },
      { id: "s2", type: "outro", narration: "Bye", durationHintSec: 6 },
    ],
  };

  it("renders, uploads to <project>/video/<lesson>-<job>.mp4, records media and completes", async () => {
    const sb = fakeSupabase({
      studio_lessons: [
        { data: { id: LESSON, project_id: PROJECT, title: "Loops", storyboard, storyboard_status: "ready" }, error: null },
      ],
      studio_projects: [{ data: { id: PROJECT, title: "C", language: "en", settings: {} }, error: null }],
      studio_media: [
        {
          data: [
            { kind: "narration", status: "ready", scene_id: "s1", storage_path: `${PROJECT}/n/s1.mp3`, duration_ms: 2000, meta: {} },
          ],
          error: null,
        },
        { data: { id: "media-1" }, error: null },
      ],
      studio_jobs: Array.from({ length: 10 }, () => ({ data: { id: JOB }, error: null })),
    });

    const out = await renderJob({
      supabase: sb,
      job: { id: JOB, project_id: PROJECT, lesson_id: LESSON },
      rootDir: "/repo",
      log: () => {},
    });

    const path = `${PROJECT}/video/${LESSON}-${JOB}.mp4`;
    expect(out).toEqual({ storagePath: path, durationMs: 10000, mediaId: "media-1" });
    expect(sb.bucket.upload).toHaveBeenCalledWith(path, expect.anything(), {
      contentType: "video/mp4",
      upsert: true,
    });
    const props = vi.mocked(renderMedia).mock.calls[0][0].inputProps;
    expect(props.scenes[0].audioUrl).toBe(`https://signed/${PROJECT}/n/s1.mp3`);
    expect(vi.mocked(renderMedia).mock.calls[0][0].codec).toBe("h264");

    const insert = opsOf(sb, "studio_media", "insert")[0][1];
    expect(insert).toMatchObject({
      project_id: PROJECT,
      lesson_id: LESSON,
      kind: "video",
      storage_path: path,
      status: "ready",
      meta: { jobId: JOB, codec: "h264" },
    });
    const updates = opsOf(sb, "studio_jobs", "update").map(([, patch]) => patch);
    expect(updates.at(-1)).toMatchObject({
      status: "succeeded",
      progress: 100,
      result: { lessonId: LESSON, mediaId: "media-1", storagePath: path },
    });
  });

  it("bundles only once per process", async () => {
    vi.mocked(bundle).mockClear();
    await getBundle("/repo", () => {});
    await getBundle("/repo", () => {});
    expect(bundle).toHaveBeenCalledTimes(0); // already bundled by the previous test
  });
});
