"use client";

import { useTranslations } from "next-intl";
import { Loader2, RotateCcw, Sparkles } from "lucide-react";
import { aiBadge } from "@/lib/courses/material-ai";
import { cx } from "@/components/courses/ui";

const TONES = {
  neutral: "bg-paper-sunken text-ink-soft",
  info: "bg-info/10 text-info",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-danger/10 text-danger",
};

/** FR72 / FR08 — one material's AI extraction badge, switch and retry. */
export function MaterialAiStatus({ title, ai, disabled, onToggle, onRetry }) {
  const t = useTranslations("Courses.materials.ai");
  const badge = aiBadge(ai);

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span
        title={t(`hint.${badge.label}`)}
        className={cx(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
          TONES[badge.tone],
        )}
      >
        {badge.busy ? (
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="h-3 w-3" aria-hidden="true" />
        )}
        {badge.percent != null
          ? t("processingPercent", { percent: badge.percent })
          : t(`status.${badge.label}`)}
        <span className="sr-only">. {t(`hint.${badge.label}`)}</span>
      </span>

      {badge.canRetry ? (
        <button
          type="button"
          onClick={onRetry}
          disabled={disabled}
          className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          {t("retry")}
        </button>
      ) : null}

      <span className="inline-flex items-center gap-1.5">
        <button
          type="button"
          role="switch"
          aria-checked={ai.enabled}
          aria-label={`${t("toggle")}: ${title}`}
          onClick={() => onToggle(!ai.enabled)}
          disabled={disabled}
          className={cx(
            "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
            ai.enabled ? "bg-primary" : "bg-border-strong",
          )}
        >
          <span
            aria-hidden="true"
            className={cx(
              "inline-block h-3 w-3 rounded-full bg-paper-raised shadow transition-transform",
              ai.enabled
                ? "translate-x-3.5 rtl:-translate-x-3.5"
                : "translate-x-0.5 rtl:-translate-x-0.5",
            )}
          />
        </button>
        <span className="text-[11px] text-ink-muted" aria-hidden="true">
          {t("toggle")}
        </span>
      </span>
    </div>
  );
}
