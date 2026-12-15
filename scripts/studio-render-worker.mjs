/**
 * AI Studio render worker: turns queued "render" jobs (studio_jobs) into MP4 lesson videos.
 *
 * Usage (from the project root, in its own terminal next to `npm run dev`):
 *
 *   npm run studio:render-worker            # poll forever
 *   npm run studio:render-worker -- --once  # render at most one queued job, then exit
 *
 * Needs, in .env.local (or the environment):
 *   NEXT_PUBLIC_SUPABASE_URL    the Supabase API URL
 *   SUPABASE_SERVICE_ROLE_KEY   service-role key (the worker has no user session; it only
 *                               touches the job it claimed and that job's project/lesson)
 * Optional:
 *   STUDIO_RENDER_POLL_MS       idle poll interval, default 3000
 *
 * Flow per job: claim atomically (UPDATE ... WHERE status='queued' RETURNING) -> load project,
 * lesson storyboard and ready narration rows -> sign narration URLs -> toVideoProps (the same
 * pure function the in-app preview uses) -> bundle src/studio-video/index.js once per process
 * -> selectComposition("LessonVideo") + renderMedia(h264) with throttled progress -> upload to
 * studio-media/<projectId>/video/<lessonId>-<jobId>.mp4 -> studio_media row (kind 'video') ->
 * job succeeded. Errors mark the job failed with a message; a job the instructor cancels is
 * aborted at the next progress tick.
 *
 * Ctrl+C stops gracefully: the current render is aborted and its job re-queued. Press Ctrl+C a
 * second time to exit immediately. The first render downloads Chrome Headless Shell (Remotion
 * does this automatically, ~100 MB). After changing src/studio-video, restart the worker so it
 * re-bundles.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { loadEnvFiles } from "./studio-render/env.mjs";
import { claimNextJob, failJob, failStaleJobs, requeueJob } from "./studio-render/jobs.mjs";
import { RenderCancelledError, renderJob } from "./studio-render/render.mjs";
import { formatDuration } from "./studio-render/log.mjs";
import os from "node:os";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnvFiles([path.join(rootDir, ".env.local"), path.join(rootDir, ".env")]);

const log = (msg) => console.log(`${new Date().toISOString().slice(11, 19)} ${msg}`);
const once = process.argv.includes("--once");
const pollMs = Math.max(500, Number(process.env.STUDIO_RENDER_POLL_MS) || 3000);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error(
    "[render] NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (in .env.local).",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let stopping = false;
let current = null; // { jobId, stop }
const idle = new AbortController();

process.on("SIGINT", () => {
  if (stopping) {
    log("[render] forced exit");
    process.exit(130);
  }
  stopping = true;
  log("[render] stopping… (Ctrl+C again to force)");
  idle.abort();
  current?.stop?.();
});
process.on("SIGTERM", () => process.emit("SIGINT"));

async function runOne() {
  const job = await claimNextJob(supabase);
  if (!job) return false;
  const waited = job.created_at ? Date.now() - Date.parse(job.created_at) : null;
  log(
    `[render] claimed job ${job.id} (lesson ${job.lesson_id})` +
      (waited != null ? `; it waited ${formatDuration(waited)} in the queue` : ""),
  );
  current = { jobId: job.id, stop: null };
  const started = Date.now();
  try {
    const out = await renderJob({
      supabase,
      job,
      rootDir,
      log,
      registerCancel: (stop) => {
        if (current?.jobId === job.id) current.stop = stop;
        if (stopping) stop();
      },
    });
    log(
      `[render] job ${job.id} done in ${((Date.now() - started) / 1000).toFixed(0)}s -> ${out.storagePath}`,
    );
  } catch (err) {
    if (err instanceof RenderCancelledError) {
      if (stopping) {
        await requeueJob(supabase, job.id);
        log(`[render] job ${job.id} re-queued`);
      } else {
        log(`[render] job ${job.id} cancelled`);
      }
    } else {
      log(`[render] job ${job.id} failed: ${err?.message ?? err}`);
      await failJob(supabase, job.id, err);
    }
  } finally {
    current = null;
  }
  return true;
}

async function main() {
  log(`[render] worker started (poll every ${pollMs} ms${once ? ", single job" : ""})`);
  log(
    `[render] machine: ${os.availableParallelism?.() ?? os.cpus().length} CPUs, ` +
      `${(os.totalmem() / 1024 ** 3).toFixed(1)} GB RAM; node ${process.version}; ` +
      `STUDIO_RENDER_CONCURRENCY=${process.env.STUDIO_RENDER_CONCURRENCY ?? "(default 4)"}`,
  );
  const stale = await failStaleJobs(supabase).catch(() => 0);
  if (stale) log(`[render] marked ${stale} stale running job(s) as failed`);

  while (!stopping) {
    let worked = false;
    try {
      worked = await runOne();
    } catch (err) {
      log(`[render] poll error: ${err?.message ?? err}`);
    }
    if (once) break;
    if (!worked && !stopping) {
      await delay(pollMs, undefined, { signal: idle.signal }).catch(() => {});
    }
  }
  log("[render] worker stopped");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error("[render] fatal:", err?.message ?? err);
    process.exit(1);
  },
);
