/**
 * How a material's AI extraction state (FR72) is shown to its instructor. Pure; the
 * component maps `label` to a translated string and `tone` to colours.
 *
 * @typedef {{ enabled: boolean, status: string, error: string | null,
 *   progress: { pagesDone: number, pagesTotal: number | null } | null }} MaterialAi
 */

const BADGES = {
  queued: { label: "queued", tone: "neutral", busy: true },
  processing: { label: "processing", tone: "info", busy: true },
  ready: { label: "ready", tone: "success", busy: false },
  failed: { label: "failed", tone: "danger", busy: false, canRetry: true },
  needs_ocr: { label: "needsOcr", tone: "warning", busy: false },
  unsupported: { label: "unsupported", tone: "neutral", busy: false },
};

/** @param {MaterialAi} ai */
export function aiBadge(ai) {
  if (!ai.enabled)
    return {
      label: "disabled",
      tone: "neutral",
      busy: false,
      percent: null,
      canRetry: false,
    };

  // Queued again after a failed attempt (e.g. the AI provider's daily limit): no
  // scheduler retries it on its own, so let the instructor retry.
  if (ai.status === "queued" && ai.error)
    return {
      label: "paused",
      tone: "warning",
      busy: false,
      percent: null,
      canRetry: true,
    };

  const badge = BADGES[ai.status] ?? BADGES.queued;
  const { pagesDone, pagesTotal } = ai.progress ?? {};
  const percent =
    ai.status === "processing" && pagesTotal
      ? Math.min(100, Math.round((pagesDone / pagesTotal) * 100))
      : null;
  return {
    label:
      ai.status === "unsupported" && ai.error === "not_pdf"
        ? "notPdf"
        : badge.label,
    tone: badge.tone,
    busy: badge.busy,
    percent,
    canRetry: Boolean(badge.canRetry),
  };
}

/** True while some material is still being prepared: the page keeps refreshing. */
export function hasPendingAi(materials) {
  return materials.some(
    (m) => m.ai?.enabled && ["queued", "processing"].includes(m.ai.status),
  );
}
