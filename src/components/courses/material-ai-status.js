"use client";

import { useTranslations } from "next-intl";
import { Loader2, RotateCcw, Sparkles } from "lucide-react";
import { aiBadge } from "@/lib/courses/material-ai";
import { cx } from "@/components/courses/ui";

const TONES = {
  neutral: "bg-paper-sunken text-ink-soft",
  info: "bg-info/10 text-info",
  success: "bg-success/10 text-success",
  warning: "bg-warm-50 text-gold-text",
  danger: "bg-danger/10 text-danger",
};

/** FR72 / FR08: one material's AI extraction badge, switch and retry. */
export function MaterialAiStatus({ title, ai, disabled, onToggle, onRetry }) {
  const t = useTranslations("Courses.materials.ai");
  const badge = aiBadge(ai);

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span
        title={t(`hint.${badge.label}`)}
        className={cx(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-semibold",
          TONES[badge.tone],
        )}
      >
        {badge.busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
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
          className="inline-flex min-h-6 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t("retry")}
        </button>
      ) : null}

      <span className="inline-flex items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={ai.enabled}
          aria-label={`${t("toggle")}: ${title}`}
          onClick={() => onToggle(!ai.enabled)}
          disabled={disabled}
          className={cx(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
            ai.enabled ? "bg-primary" : "bg-border-strong",
          )}
        >
          <span
            aria-hidden="true"
            className={cx(
              "inline-block h-5 w-5 rounded-full bg-paper-raised shadow transition-transform",
              ai.enabled
                ? "translate-x-5.5 rtl:-translate-x-5.5"
                : "translate-x-0.5 rtl:-translate-x-0.5",
            )}
          />
        </button>
        <span className="text-sm text-ink-soft" aria-hidden="true">
          {t("toggle")}
        </span>
      </span>
    </div>
  );
}
