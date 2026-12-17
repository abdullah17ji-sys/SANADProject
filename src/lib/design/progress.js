// No bar in the product has more steps; this also stops a bad total from
// allocating millions of segments.
const MAX_STEPS = 100;

/** A whole percent in 0..100. Missing or non-numeric input counts as 0. */
export function clampPercent(value) {
  const n = Number(value);
  if (Number.isNaN(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * One state per step: "done", "current" or "todo". `done` is a count (the first
 * n steps) or a list of step indexes (answers given out of order). `current` is a
 * 0-based whole number and wins over done, so a revisited question still shows as
 * current; anything else (null, 1.5) marks no step as current.
 */
export function segmentStates(options) {
  const { total, done = 0, current = null } = options ?? {};
  const n = Number(total);
  const size = Number.isFinite(n)
    ? Math.min(MAX_STEPS, Math.max(0, Math.floor(n)))
    : 0;
  const doneSet = Array.isArray(done) ? new Set(done) : null;
  const doneCount = doneSet ? 0 : Math.max(0, Math.floor(Number(done) || 0));
  const currentIndex =
    current === null || current === "" ? Number.NaN : Number(current);

  return Array.from({ length: size }, (_, i) => {
    if (Number.isInteger(currentIndex) && i === currentIndex) return "current";
    if (doneSet ? doneSet.has(i) : i < doneCount) return "done";
    return "todo";
  });
}
