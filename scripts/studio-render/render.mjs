import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os, { tmpdir } from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, renderMedia, selectComposition } from "@remotion/renderer";
import { narrationFromMedia, toVideoProps, videoStoragePath } from "../../src/lib/studio/video/props.js";
import {
  STUDIO_BUCKET,
  completeJob,
  createProgressReporter,
  loadRenderInputs,
  reportProgress,
  signNarration,
} from "./jobs.mjs";
import { createJobLogger } from "./log.mjs";

export const COMPOSITION_ID = "LessonVideo";

/** Parallel browser tabs per render: STUDIO_RENDER_CONCURRENCY (1-16), default 4. */
function renderConcurrency() {
  const n = Number.parseInt(process.env.STUDIO_RENDER_CONCURRENCY ?? "", 10);
  return Number.isInteger(n) && n >= 1 && n <= 16 ? n : 4;
}

let bundlePromise = null;

/**
 * Bundle src/studio-video/index.js with webpack ONCE per worker process and reuse the bundle
 * directory for every render. Restart the worker after changing the motion-graphics code.
 */
export function getBundle(rootDir, log = console.log) {
  if (!bundlePromise) {
    const entryPoint = path.join(rootDir, "src", "studio-video", "index.js");
    log(`[render] bundling ${path.relative(rootDir, entryPoint)} (first job only)...`);
    const started = Date.now();
    bundlePromise = bundle({ entryPoint, onProgress: () => {} })
      .then((location) => {
        log(`[render] bundle ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);
        return location;
      })
      .catch((err) => {
        bundlePromise = null; // allow a retry on the next job (e.g. after a code fix)
        throw err;
      });
  }
  return bundlePromise;
}

export class RenderCancelledError extends Error {
  constructor() {
    super("Render cancelled");
    this.name = "RenderCancelledError";
  }
}

/**
 * Render one claimed job end to end: props -> MP4 -> storage -> studio_media -> job succeeded.
 * `registerCancel(stop)` hands the caller a function that aborts the render (SIGINT).
 * @param {{ supabase: any, job: any, rootDir: string, log?: (msg: string) => void,
 *   registerCancel?: (stop: () => void) => void }} ctx
 */
export async function renderJob(ctx) {
  const logger = createJobLogger({ log: ctx.log ?? console.log, jobId: ctx.job.id });
  try {
    return await renderJobWith(logger, ctx);
  } catch (err) {
    // A cancel is a normal outcome the worker already logs; everything else names its phase.
    if (!(err instanceof RenderCancelledError)) logger.fail(err);
    throw err;
  }
}

async function renderJobWith(logger, { supabase, job, rootDir, log = console.log, registerCancel }) {
  logger.phase("preparing", "loading the lesson and signing narration audio");
  await reportProgress(supabase, job.id, { progress: 1, message: "Preparing lesson" });
  const { project, lesson, narrationRows } = await loadRenderInputs(supabase, job);

  const urls = await signNarration(supabase, narrationRows);
  const built = toVideoProps({ project, lesson, narration: narrationFromMedia(narrationRows, urls) });
  if (!built.ok) throw new Error(`Invalid video input: ${built.message}`);
  const inputProps = built.props;
  log(
    `[render] job ${job.id}: "${inputProps.title}" — ${built.stats.scenes} scenes, ` +
      `${built.stats.narrated} narrated`,
  );

  logger.phase("bundling", "webpack bundle (built once per worker start, reused after)");
  await reportProgress(supabase, job.id, { progress: 3, message: "Bundling video components" });
  const serveUrl = await getBundle(rootDir, log);

  logger.phase("selecting composition", "opens headless Chrome; the first run downloads it (~100 MB)");
  const composition = await selectComposition({ serveUrl, id: COMPOSITION_ID, inputProps });
  const concurrency = renderConcurrency();
  logger.info(
    `video ${composition.width}x${composition.height} @ ${composition.fps} fps, ` +
      `${composition.durationInFrames} frames (${(composition.durationInFrames / composition.fps).toFixed(0)}s)`,
  );
  logger.info(
    `machine: ${os.availableParallelism?.() ?? os.cpus().length} CPUs, ` +
      `${(os.totalmem() / 1024 ** 3).toFixed(1)} GB RAM, ${(os.freemem() / 1024 ** 3).toFixed(1)} GB free; ` +
      `render concurrency ${concurrency}`,
  );

  const { cancelSignal, cancel } = makeCancelSignal();
  let cancelled = false;
  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    cancel();
  };
  registerCancel?.(stop);

  const report = createProgressReporter(supabase, job.id, {
    onStopped: () => {
      log(`[render] job ${job.id} was cancelled — stopping`);
      stop();
    },
  });

  const workDir = await mkdtemp(path.join(tmpdir(), "sanad-render-"));
  const outputLocation = path.join(workDir, "lesson.mp4");
  try {
    logger.phase("rendering frames", `${composition.durationInFrames} frames, ${concurrency} browser tabs`);
    report(5, "Rendering frames");
    try {
      await renderMedia({
        composition,
        serveUrl,
        codec: "h264",
        inputProps,
        outputLocation,
        cancelSignal,
        // Remotion's default (half the CPU threads) opens one browser tab per thread; on large
        // machines that runs out of memory mid-render ("browser crashed"). Cap it.
        concurrency,
        onProgress: ({ progress, stitchStage, renderedFrames, encodedFrames }) => {
          logger.progress({
            progress,
            renderedFrames,
            encodedFrames,
            totalFrames: composition.durationInFrames,
            stitchStage,
          });
          report(
            5 + progress * 88,
            stitchStage === "muxing" ? "Mixing audio" : "Rendering frames",
          );
        },
      });
    } catch (err) {
      if (cancelled) throw new RenderCancelledError();
      throw err;
    }
    if (cancelled) throw new RenderCancelledError();

    logger.phase("uploading", "reading the MP4 and sending it to storage");
    const running = await reportProgress(supabase, job.id, { progress: 95, message: "Uploading video" });
    if (!running) throw new RenderCancelledError();

    const storagePath = videoStoragePath(job.project_id, lesson.id, job.id);
    const [file, info] = await Promise.all([readFile(outputLocation), stat(outputLocation)]);
    const { error: uploadError } = await supabase.storage
      .from(STUDIO_BUCKET)
      .upload(storagePath, file, { contentType: "video/mp4", upsert: true });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
    logger.info(`uploaded ${(info.size / 1024 ** 2).toFixed(1)} MB to ${storagePath}`);
    logger.phase("saving record");

    const durationMs = Math.round((composition.durationInFrames / composition.fps) * 1000);
    const { data: media, error: mediaError } = await supabase
      .from("studio_media")
      .insert({
        project_id: job.project_id,
        lesson_id: lesson.id,
        kind: "video",
        storage_path: storagePath,
        mime_type: "video/mp4",
        duration_ms: durationMs,
        status: "ready",
        meta: {
          jobId: job.id,
          codec: "h264",
          width: composition.width,
          height: composition.height,
          fps: composition.fps,
          frames: composition.durationInFrames,
          sizeBytes: info.size,
          narratedScenes: built.stats.narrated,
          scenes: built.stats.scenes,
        },
      })
      .select("id")
      .single();
    if (mediaError) {
      await supabase.storage.from(STUDIO_BUCKET).remove([storagePath]);
      throw new Error(`Could not save video record: ${mediaError.message}`);
    }

    const done = await completeJob(supabase, job.id, {
      lessonId: lesson.id,
      mediaId: media.id,
      storagePath,
      durationMs,
    });
    if (!done) log(`[render] job ${job.id} finished but was cancelled meanwhile; video kept`);
    logger.done(`${built.stats.scenes} scenes, ${built.stats.narrated} narrated`);
    return { storagePath, durationMs, mediaId: media.id };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
