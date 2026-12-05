"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, CircleDashed, FileWarning, Loader2, XCircle } from "lucide-react";
import { cx } from "@/components/courses/ui";

export const primaryBtn = "btn-dark";

export const secondaryBtn = "btn-secondary rounded-full";

export const ghostBtn = "btn-ghost";

export const iconBtn = "btn-icon h-8 w-8 rounded-full";

export const fieldInput =
  "w-full rounded-xl border border-border bg-paper px-3.5 py-2 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-primary/60 aria-[invalid=true]:border-danger";

export const fieldLabel = "mb-1.5 block text-[13px] font-medium text-ink";

const STATUS = {
  empty: { icon: CircleDashed, tone: "bg-paper-sunken text-ink-muted" },
  generating: { icon: Loader2, tone: "bg-warm-50 text-warm-800", spin: true },
  ready: { icon: CheckCircle2, tone: "bg-success/15 text-success" },
  failed: { icon: XCircle, tone: "bg-danger/10 text-danger" },
  noContent: { icon: FileWarning, tone: "bg-paper-sunken text-ink-muted" },
};

/** Quiz status pill: empty | generating | ready | failed | noContent. */
export function StatusPill({ status }) {
  const t = useTranslations("Studio.assessments.status");
  const s = STATUS[status] ?? STATUS.empty;
  const Icon = s.icon;
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        s.tone,
      )}
    >
      <Icon className={cx("h-3.5 w-3.5", s.spin && "animate-spin")} aria-hidden="true" />
      {t(status in STATUS ? status : "empty")}
    </span>
  );
}

const DIFFICULTY_TONE = {
  easy: "bg-success/15 text-success",
  medium: "bg-warning/15 text-warning",
  hard: "bg-danger/10 text-danger",
};

export function DifficultyBadge({ difficulty }) {
  const t = useTranslations("Studio.assessments.difficulty");
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        DIFFICULTY_TONE[difficulty] ?? DIFFICULTY_TONE.medium,
      )}
    >
      {t(difficulty in DIFFICULTY_TONE ? difficulty : "medium")}
    </span>
  );
}

/** Error from a service reason code ("not_configured", "timeout"...). */
export function ReasonAlert({ reason, className }) {
  const t = useTranslations("Studio.assessments.errors");
  if (!reason) return null;
  const known = [
    "unauthenticated",
    "not_found",
    "invalid",
    "not_configured",
    "timeout",
    "unavailable",
    "invalid_output",
    "forbidden",
  ];
  return (
    <div
      role="alert"
      className={cx(
        "flex items-start gap-2 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger",
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{t(known.includes(reason) ? reason : "unknown")}</span>
    </div>
  );
}

/** Thin progress bar (value 0..1). */
export function ProgressBar({ value, label }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-2 w-full overflow-hidden rounded-full bg-paper-sunken"
    >
      <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}
