import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/repositories/studio-repository", () => ({
  STUDIO_BUCKET: "studio-media",
  studioSession: vi.fn(),
  studioFailure: vi.fn(() => ({ ok: false, reason: "unknown" })),
  getStudioLesson: vi.fn(),
  getStudioProject: vi.fn(),
  listStudioLessons: vi.fn(),
}));

import * as repo from "@/repositories/studio-repository";
import {
  buildVideoProps,
  cancelRender,
  countNarrated,
  getRenderJob,
  getVideoOverview,
  requestRender,
} from "@/lib/studio/video/service";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const LESSON = "22222222-2222-4222-8222-222222222222";
const JOB = "33333333-3333-4333-8333-333333333333";
const MEDIA = "44444444-4444-4444-8444-444444444444";

const storyboard = {
  title: "Loops",
  scenes: [
    { id: "s1", type: "title", narration: "Hello", durationHintSec: 4 },
    { id: "s2", type: "outro", narration: "Bye", durationHintSec: 6 },
  ],
};

const lesson = {
  id: LESSON,
  projectId: PROJECT,
  title: "Loops",
  storyboard,
  storyboardStatus: "ready",
  moduleKey: "m1",
  lessonKey: "m1-l1",
  position: 0,
};
const project = { id: PROJECT, title: "Course", language: "ar", settings: {} };

/**
 * Chainable fake of the supabase query builder. `results` is a queue per table: each finished
 * query (maybeSingle / single / await) takes the next result. Calls are recorded for assertions.
 */
function fakeSupabase({ tables = {}, storage = {} } = {}) {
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
    createSignedUrl: vi.fn(async (p, _ttl, opts) => ({
      data: { signedUrl: `https://signed/${p}${opts?.download ? `?download=${opts.download}` : ""}` },
      error: null,
    })),
    ...storage,
  };
  return { from, storage: { from: () => bucket }, calls, bucket };
}

beforeEach(() => {
  vi.mocked(repo.getStudioLesson).mockResolvedValue(lesson);
  vi.mocked(repo.getStudioProject).mockResolvedValue(project);
  vi.mocked(repo.listStudioLessons).mockResolvedValue([lesson]);
});

describe("buildVideoProps", () => {
  it("rejects bad ids and missing sessions", async () => {
    expect(await buildVideoProps("nope")).toEqual({ ok: false, reason: "invalid" });
    vi.mocked(repo.studioSession).mockResolvedValue(null);
    expect(await buildVideoProps(LESSON)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("returns not_found for a lesson the caller cannot see", async () => {
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase: fakeSupabase(), user: { id: "u" } });
    vi.mocked(repo.getStudioLesson).mockResolvedValue(null);
    expect(await buildVideoProps(LESSON)).toEqual({ ok: false, reason: "not_found" });
  });

  it("signs narration and builds rtl props", async () => {
    const supabase = fakeSupabase({
      tables: {
        studio_media: [
          {
            data: [
              {
                kind: "narration",
                status: "ready",
                scene_id: "s1",
                storage_path: `${PROJECT}/narration/s1.mp3`,
                duration_ms: 3000,
                meta: { words: [{ text: "مرحبا", startMs: 0, endMs: 500 }] },
              },
            ],
            error: null,
          },
        ],
      },
    });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    const res = await buildVideoProps(LESSON);
    expect(res.ok).toBe(true);
    expect(res.props.direction).toBe("rtl");
    expect(res.props.scenes[0].audioUrl).toBe(`https://signed/${PROJECT}/narration/s1.mp3`);
    expect(res.props.scenes[1].audioUrl).toBe("");
    expect(res.stats).toEqual({ scenes: 2, narrated: 1, silent: ["s2"] });
    expect(supabase.bucket.createSignedUrls).toHaveBeenCalledWith([`${PROJECT}/narration/s1.mp3`], 21600);
  });

  it("does not sign when signed=false but keeps narration timing", async () => {
    const supabase = fakeSupabase({
      tables: {
        studio_media: [
          {
            data: [
              { kind: "narration", status: "ready", scene_id: "s1", storage_path: "x", duration_ms: 3000, meta: {} },
            ],
            error: null,
          },
        ],
      },
    });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    const res = await buildVideoProps(LESSON, { signed: false });
    expect(supabase.bucket.createSignedUrls).not.toHaveBeenCalled();
    expect(res.props.scenes[0].audioUrl).toBe("");
    expect(res.props.scenes[0].durationInFrames).toBe(Math.ceil(3.7 * 30));
  });

  it("is invalid without a storyboard", async () => {
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase: fakeSupabase(), user: { id: "u" } });
    vi.mocked(repo.getStudioLesson).mockResolvedValue({ ...lesson, storyboard: null });
    expect(await buildVideoProps(LESSON)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("requestRender", () => {
  it("queues a render job with the lesson id in result", async () => {
    const row = {
      id: JOB,
      project_id: PROJECT,
      lesson_id: LESSON,
      kind: "render",
      status: "queued",
      progress: 0,
      result: { lessonId: LESSON },
    };
    const supabase = fakeSupabase({
      tables: { studio_jobs: [{ data: null, error: null }, { data: row, error: null }] },
    });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    const res = await requestRender(LESSON);
    expect(res.ok).toBe(true);
    expect(res.job).toMatchObject({ id: JOB, status: "queued", lessonId: LESSON });
    const insert = supabase.calls.find((c) => c.ops.some(([op]) => op === "insert"));
    expect(insert.ops.find(([op]) => op === "insert")[1]).toEqual({
      project_id: PROJECT,
      lesson_id: LESSON,
      kind: "render",
      status: "queued",
      progress: 0,
      result: { lessonId: LESSON },
    });
  });

  it("reuses an active job instead of queuing a duplicate", async () => {
    const supabase = fakeSupabase({
      tables: {
        studio_jobs: [{ data: { id: JOB, lesson_id: LESSON, kind: "render", status: "running" }, error: null }],
      },
    });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    const res = await requestRender(LESSON);
    expect(res).toMatchObject({ ok: true, reused: true, job: { id: JOB, status: "running" } });
    expect(supabase.calls.some((c) => c.ops.some(([op]) => op === "insert"))).toBe(false);
  });

  it("refuses lessons whose storyboard is not ready", async () => {
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase: fakeSupabase(), user: { id: "u" } });
    vi.mocked(repo.getStudioLesson).mockResolvedValue({ ...lesson, storyboardStatus: "generating" });
    expect(await requestRender(LESSON)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("cancelRender / getRenderJob", () => {
  it("cancel only touches active jobs", async () => {
    const supabase = fakeSupabase({ tables: { studio_jobs: [{ data: null, error: null }] } });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    expect(await cancelRender(JOB)).toEqual({ ok: false, reason: "not_found" });
    const ops = supabase.calls[0].ops;
    expect(ops).toContainEqual(["in", "status", ["queued", "running"]]);
  });

  it("returns the job with signed play + download urls when it succeeded", async () => {
    const path = `${PROJECT}/video/${LESSON}-${JOB}.mp4`;
    const supabase = fakeSupabase({
      tables: {
        studio_jobs: [
          {
            data: {
              id: JOB,
              project_id: PROJECT,
              lesson_id: LESSON,
              kind: "render",
              status: "succeeded",
              progress: 100,
              result: { lessonId: LESSON, mediaId: MEDIA, storagePath: path },
            },
            error: null,
          },
        ],
        studio_media: [
          {
            data: { id: MEDIA, storage_path: path, duration_ms: 61000, meta: { jobId: JOB }, created_at: "t" },
            error: null,
          },
        ],
      },
    });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    const res = await getRenderJob(JOB);
    expect(res.ok).toBe(true);
    expect(res.job.status).toBe("succeeded");
    expect(res.video).toMatchObject({
      id: MEDIA,
      url: `https://signed/${path}`,
      downloadUrl: `https://signed/${path}?download=Loops.mp4`,
      durationMs: 61000,
      jobId: JOB,
    });
  });

  it("is not_found for someone else's job (RLS hides it)", async () => {
    const supabase = fakeSupabase({ tables: { studio_jobs: [{ data: null, error: null }] } });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    expect(await getRenderJob(JOB)).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("getVideoOverview", () => {
  it("summarises readiness, latest job and latest video per lesson", async () => {
    const supabase = fakeSupabase({
      tables: {
        studio_media: [
          {
            data: [
              { lesson_id: LESSON, kind: "video", status: "ready", storage_path: "v-new.mp4", duration_ms: 1, meta: {} },
              { lesson_id: LESSON, kind: "video", status: "ready", storage_path: "v-old.mp4", duration_ms: 1, meta: {} },
              { lesson_id: LESSON, kind: "narration", status: "ready", scene_id: "s1", storage_path: "n1" },
            ],
            error: null,
          },
        ],
        studio_jobs: [
          {
            data: [
              { id: JOB, lesson_id: LESSON, kind: "render", status: "running", progress: 40 },
              { id: "old", lesson_id: LESSON, kind: "render", status: "succeeded", progress: 100 },
            ],
            error: null,
          },
        ],
      },
    });
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase, user: { id: "u" } });
    const res = await getVideoOverview(PROJECT);
    expect(res.ok).toBe(true);
    expect(res.lessons).toHaveLength(1);
    expect(res.lessons[0]).toMatchObject({
      id: LESSON,
      storyboardReady: true,
      sceneCount: 2,
      narratedCount: 1,
      estimatedSec: 10,
      job: { id: JOB, status: "running", progress: 40 },
      video: { url: "https://signed/v-new.mp4" },
    });
  });

  it("is not_found for an unknown project", async () => {
    vi.mocked(repo.studioSession).mockResolvedValue({ supabase: fakeSupabase(), user: { id: "u" } });
    vi.mocked(repo.getStudioProject).mockResolvedValue(null);
    expect(await getVideoOverview(PROJECT)).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("countNarrated", () => {
  it("counts only ready narration of scenes in the storyboard", () => {
    expect(
      countNarrated(storyboard, [
        { status: "ready", scene_id: "s1", storage_path: "a" },
        { status: "ready", scene_id: "zz", storage_path: "b" },
        { status: "failed", scene_id: "s2", storage_path: "c" },
      ]),
    ).toEqual({ sceneCount: 2, narratedCount: 1, estimatedSec: 10 });
    expect(countNarrated(null, null)).toEqual({ sceneCount: 0, narratedCount: 0, estimatedSec: 0 });
  });
});
