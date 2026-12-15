import { describe, it, expect } from "vitest";
import { createJobLogger, formatDuration } from "../scripts/studio-render/log.mjs";

function setup(opts = {}) {
  let t = 1_000_000;
  const lines = [];
  const logger = createJobLogger({
    log: (m) => lines.push(m),
    jobId: "26999cbe-cc4a-411d-ab98-ac8e6f0c32c5",
    now: () => t,
    ...opts,
  });
  return { logger, lines, advance: (ms) => (t += ms) };
}

describe("formatDuration", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatDuration(45_000)).toBe("45s");
    expect(formatDuration(185_000)).toBe("3m 05s");
    expect(formatDuration(3_720_000)).toBe("1h 02m");
    expect(formatDuration(-1)).toBe("?");
    expect(formatDuration(NaN)).toBe("?");
  });
});

describe("createJobLogger", () => {
  it("logs each phase start and how long it took, tagged with the short job id", () => {
    const { logger, lines, advance } = setup();
    logger.phase("bundling", "webpack");
    advance(80_000);
    logger.phase("uploading");
    expect(lines[0]).toBe("[render] job 26999cbe ▶ bundling — webpack");
    expect(lines[1]).toBe("[render] job 26999cbe ✓ bundling took 1m 20s");
    expect(lines[2]).toBe("[render] job 26999cbe ▶ uploading");
  });

  it("logs frame progress every stepPct with speed and ETA", () => {
    const { logger, lines, advance } = setup({ minIntervalMs: 1e12 });
    logger.phase("rendering frames");
    lines.length = 0;
    advance(60_000);
    logger.progress({ progress: 0.05, renderedFrames: 270, totalFrames: 5400 });
    advance(1000);
    logger.progress({ progress: 0.06, renderedFrames: 324, totalFrames: 5400 }); // below the step
    advance(60_000);
    logger.progress({ progress: 0.1, renderedFrames: 540, totalFrames: 5400 });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("5% (270/5400 frames)");
    expect(lines[0]).toContain("4.5 fps");
    expect(lines[0]).toContain("elapsed 1m 00s");
    expect(lines[0]).toMatch(/ETA \d+m/);
    expect(lines[1]).toContain("10% (540/5400 frames)");
  });

  it("still logs a slow render at least every minIntervalMs while it moves", () => {
    const { logger, lines, advance } = setup({ stepPct: 50, minIntervalMs: 30_000 });
    logger.phase("rendering frames");
    lines.length = 0;
    advance(31_000);
    logger.progress({ progress: 0.01, renderedFrames: 54, totalFrames: 5400 });
    expect(lines).toHaveLength(1);
  });

  it("copes with progress events that lack frame counts", () => {
    const { logger, lines, advance } = setup();
    logger.phase("rendering frames");
    lines.length = 0;
    advance(5000);
    logger.progress({ progress: 0.5, stitchStage: "encoding" });
    expect(lines[0]).toContain("50%");
  });

  it("ends with a summary of where the time went", () => {
    const { logger, lines, advance } = setup();
    logger.phase("bundling");
    advance(80_000);
    logger.phase("rendering frames");
    advance(1_200_000);
    const out = logger.done("8 scenes");
    expect(out.totalMs).toBe(1_280_000);
    const last = lines.at(-1);
    expect(last).toContain("finished in 21m 20s (8 scenes)");
    expect(last).toContain("bundling 1m 20s | rendering frames 20m 00s");
  });

  it("names the phase a job failed in", () => {
    const { logger, lines, advance } = setup();
    logger.phase("uploading");
    advance(4000);
    logger.fail(new Error("Upload failed: 413"));
    expect(lines.at(-1)).toBe('[render] job 26999cbe ✖ failed during "uploading" after 4s: Upload failed: 413');
  });
});
