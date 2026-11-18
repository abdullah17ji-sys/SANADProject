"use client";

import { useTranslations } from "next-intl";
import { Briefcase, MonitorPlay, PencilRuler, Presentation } from "lucide-react";
import { cx } from "@/components/courses/ui";

/** Look of each lesson kind. */
export const KIND_META = {
  lecture: { icon: Presentation, className: "bg-info/10 text-info" },
  demo: { icon: MonitorPlay, className: "bg-warm-50 text-warm-800" },
  practice: { icon: PencilRuler, className: "bg-success/15 text-success" },
  case: { icon: Briefcase, className: "bg-primary-soft text-primary" },
};

export function KindBadge({ kind }) {
  const t = useTranslations("Studio.syllabus");
  const meta = KIND_META[kind] ?? KIND_META.lecture;
  const Icon = meta.icon;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        meta.className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(`kinds.${kind in KIND_META ? kind : "lecture"}`)}
    </span>
  );
}

/** "1 h 30 min" / "45 min" / "2 h", localized. */
export function useFormatMinutes() {
  const t = useTranslations("Studio.syllabus");
  return (minutes) => {
    const total = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h && m) return t("duration.hm", { h, m });
    if (h) return t("duration.h", { h });
    return t("duration.m", { m });
  };
}

const KNOWN_REASONS = new Set([
  "unauthenticated",
  "not_found",
  "invalid",
  "not_configured",
  "timeout",
  "unavailable",
  "invalid_output",
  "forbidden",
  "unknown",
]);

/** Error text for a failed action. */
export function useReasonMessage() {
  const t = useTranslations("Studio.syllabus");
  return (result) => {
    if (result?.detail === "brief_missing") return t("errors.brief_missing");
    const reason = KNOWN_REASONS.has(result?.reason) ? result.reason : "unknown";
    return t(`errors.${reason}`);
  };
}

export function Alert({ tone = "danger", icon: Icon, children, className }) {
  const tones = {
    danger: "border-danger/30 bg-danger/5 text-danger",
    warning: "border-warning/40 bg-warning/10 text-ink",
    info: "border-border bg-paper-sunken text-ink-soft",
    success: "border-success/30 bg-success/10 text-ink",
  };
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx("flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", tones[tone], className)}
    >
      {Icon ? <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : null}
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
    </div>
  );
}
