"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { cx, input } from "@/components/courses/ui";
import { generateSyllabusAction } from "@/app/dashboard/studio/[projectId]/syllabus/actions";
import { Alert, useReasonMessage } from "@/components/studio/syllabus/shared";

const PHASES = ["draft", "critique", "refine"];

/**
 * Feedback box + "Generate" button for the whole syllabus (draft -> critique -> refine).
 *
 * @param {{
 *   projectId: string,
 *   aiConfigured: boolean,
 *   mode: "first" | "regenerate",
 *   warnings?: string[],        // shown for confirmation before regenerating
 *   onGenerated: (result: { syllabus: object, phases: object, critique: object | null }) => void,
 *   onPendingChange?: (pending: boolean) => void,
 * }} props
 */
export function GeneratePanel({ projectId, aiConfigured, mode, warnings = [], onGenerated, onPendingChange }) {
  const t = useTranslations("Studio.syllabus");
  const tShell = useTranslations("Studio.shell");
  const reasonMessage = useReasonMessage();
  const fieldId = useId();
  const [feedback, setFeedback] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);

  function run() {
    if (warnings.length && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError(null);
    startTransition(async () => {
      let result;
      try {
        result = await generateSyllabusAction(projectId, feedback.trim());
      } catch {
        result = { ok: false, reason: "unavailable" };
      }
      if (!result?.ok) {
        setError(reasonMessage(result));
        return;
      }
      setFeedback("");
      onGenerated(result);
    });
  }

  if (!aiConfigured) {
    return (
      <Alert tone="info" icon={AlertTriangle}>
        <p>{tShell("notConfigured")}</p>
        <p className="text-xs text-ink-muted">{t("generate.manualHint")}</p>
      </Alert>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={fieldId} className="mb-1.5 block text-[13px] font-medium text-ink">
          {mode === "first" ? t("generate.feedbackLabelFirst") : t("generate.feedbackLabel")}
          <span className="ms-1 font-normal text-ink-muted">{t("optional")}</span>
        </label>
        <textarea
          id={fieldId}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          maxLength={2000}
          rows={3}
          disabled={pending}
          placeholder={mode === "first" ? t("generate.feedbackPlaceholderFirst") : t("generate.feedbackPlaceholder")}
          className={cx(input, "resize-y py-2.5 leading-relaxed")}
        />
      </div>

      {confirming ? (
        <Alert tone="warning" icon={AlertTriangle}>
          <p className="font-semibold">{t("generate.confirmTitle")}</p>
          <ul className="list-disc space-y-1 ps-5 text-ink-soft">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={run}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t("generate.confirm")}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-sunken"
            >
              {t("cancel")}
            </button>
          </div>
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="danger" icon={AlertTriangle}>
          <p>{error}</p>
        </Alert>
      ) : null}

      {pending ? (
        <GenerationProgress />
      ) : confirming ? null : (
        <button
          type="button"
          onClick={run}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper shadow-soft transition-opacity hover:opacity-90"
        >
          {mode === "first" ? (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          {mode === "first" ? t("generate.first") : t("generate.again")}
        </button>
      )}
    </div>
  );
}

/** Elapsed time + the three phases. The server does not stream progress, so no phase is claimed as current. */
function GenerationProgress() {
  const t = useTranslations("Studio.syllabus");
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div role="status" aria-live="polite" className="space-y-3 rounded-2xl border border-border bg-paper-sunken p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {t("generate.working")}
        <span className="ms-auto font-normal text-ink-muted tabular-nums" aria-hidden="true">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
      </p>
      <ol className="grid gap-2 sm:grid-cols-3">
        {PHASES.map((phase, i) => (
          <li key={phase} className="flex items-start gap-2 rounded-xl bg-paper-raised px-3 py-2 text-xs text-ink-soft">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paper-sunken text-[11px] font-semibold text-ink">
              {i + 1}
            </span>
            <span>
              <span className="block font-semibold text-ink">{t(`phases.${phase}.title`)}</span>
              {t(`phases.${phase}.body`)}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink-muted">{t("generate.patience")}</p>
    </div>
  );
}

/** Summary of what the last generation did (phases + the reviewer's notes). */
export function GenerationReport({ result, onDismiss }) {
  const t = useTranslations("Studio.syllabus");
  if (!result) return null;
  const { phases, critique } = result;
  const issues = critique?.issues ?? [];
  const coverage = critique?.coverage ?? [];
  const covered = coverage.filter((c) => c.status === "covered").length;
  return (
    <Alert tone="success" icon={CheckCircle2}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{t("report.title")}</p>
        <button type="button" onClick={onDismiss} className="text-xs font-semibold text-ink-muted hover:text-ink">
          {t("report.dismiss")}
        </button>
      </div>
      <ul className="flex flex-wrap gap-2 text-xs">
        {PHASES.map((p) => (
          <li key={p} className="rounded-full bg-paper-raised px-2.5 py-0.5 text-ink-soft">
            {t(`phases.${p}.title`)}: {t(`report.status.${phases?.[p] ?? "skipped"}`)}
          </li>
        ))}
      </ul>
      {coverage.length ? (
        <p className="text-xs text-ink-soft">{t("report.coverage", { covered, total: coverage.length })}</p>
      ) : null}
      {phases?.refine === "done" && issues.length ? (
        <details className="text-xs text-ink-soft">
          <summary className="cursor-pointer font-semibold text-ink">
            {t("report.applied", { count: issues.length })}
          </summary>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            {issues.slice(0, 8).map((issue, i) => (
              <li key={i}>{issue.problem}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {phases?.critique !== "done" ? <p className="text-xs text-ink-muted">{t("report.noReview")}</p> : null}
    </Alert>
  );
}
