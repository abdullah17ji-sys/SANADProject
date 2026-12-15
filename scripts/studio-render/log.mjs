/**
 * Console logging for the render worker: one line per phase of a job, plus frame progress with
 * speed and ETA, so "why is it slow?" can be answered from the worker's logs alone (the progress
 * percentage otherwise only goes to the database).
 *
 * Pure apart from the injected `log` and `now`, so it is unit-tested without a render.
 */

/** 45000 -> "45s", 185000 -> "3m 05s", 3720000 -> "1h 02m". */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "?";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/**
 * @param {{ log: (msg: string) => void, jobId: string, now?: () => number,
 *   stepPct?: number, minIntervalMs?: number }} opts
 * `stepPct`: log frame progress every this many percent; `minIntervalMs`: ...or at least this
 * often while the percentage keeps moving (a slow render should not look frozen).
 */
export function createJobLogger({ log, jobId, now = Date.now, stepPct = 5, minIntervalMs = 30_000 }) {
  const tag = `[render] job ${String(jobId).slice(0, 8)}`;
  const jobStart = now();
  const phases = []; // { name, ms }
  let phase = null; // { name, start }
  let renderStart = null;
  let lastLoggedPct = -1;
  let lastLoggedAt = 0;

  function closePhase() {
    if (!phase) return;
    const ms = now() - phase.start;
    phases.push({ name: phase.name, ms });
    log(`${tag} ✓ ${phase.name} took ${formatDuration(ms)}`);
    phase = null;
  }

  return {
    /** Free-form detail line (sizes, resolution, CPU...). */
    info(message) {
      log(`${tag} ${message}`);
    },

    /** Ends the current phase (logging how long it took) and starts the next. */
    phase(name, detail = "") {
      closePhase();
      phase = { name, start: now() };
      if (name === "rendering frames") {
        renderStart = phase.start;
        lastLoggedPct = -1;
        lastLoggedAt = 0;
      }
      log(`${tag} ▶ ${name}${detail ? ` — ${detail}` : ""}`);
    },

    /** Call from renderMedia's onProgress; logs only every `stepPct` percent / `minIntervalMs`. */
    progress({ progress, renderedFrames, encodedFrames, totalFrames, stitchStage }) {
      const pct = Math.floor((progress ?? 0) * 100);
      const t = now();
      const stepDue = pct >= lastLoggedPct + stepPct;
      const timeDue = t - lastLoggedAt >= minIntervalMs && pct > lastLoggedPct;
      if (!stepDue && !timeDue) return;
      lastLoggedPct = pct;
      lastLoggedAt = t;

      const elapsed = t - (renderStart ?? t);
      const done = Number.isFinite(renderedFrames)
        ? renderedFrames
        : Number.isFinite(totalFrames)
          ? Math.round(progress * totalFrames)
          : null;
      const parts = [`${pct}%`];
      if (done != null && Number.isFinite(totalFrames)) parts[0] += ` (${done}/${totalFrames} frames)`;
      if (done != null && elapsed > 1000) {
        const fps = done / (elapsed / 1000);
        parts.push(`${fps.toFixed(1)} fps`);
        if (Number.isFinite(totalFrames) && fps > 0 && done < totalFrames) {
          parts.push(`ETA ${formatDuration(((totalFrames - done) / fps) * 1000)}`);
        }
      }
      parts.push(`elapsed ${formatDuration(elapsed)}`);
      if (Number.isFinite(encodedFrames) && Number.isFinite(renderedFrames) && encodedFrames < renderedFrames) {
        parts.push(`encoded ${encodedFrames}`);
      }
      if (stitchStage && stitchStage !== "encoding") parts.push(stitchStage);
      log(`${tag}   ${parts.join(" · ")}`);
    },

    /** Final line: where the time went. */
    done(extra = "") {
      closePhase();
      const total = now() - jobStart;
      const split = phases.map((p) => `${p.name} ${formatDuration(p.ms)}`).join(" | ");
      log(`${tag} ✔ finished in ${formatDuration(total)}${extra ? ` (${extra})` : ""} — ${split}`);
      return { totalMs: total, phases };
    },

    /** Failure line naming the phase it died in. */
    fail(err) {
      const where = phase?.name ?? "unknown phase";
      const total = now() - jobStart;
      phase = null;
      log(`${tag} ✖ failed during "${where}" after ${formatDuration(total)}: ${err?.message ?? err}`);
    },
  };
}
