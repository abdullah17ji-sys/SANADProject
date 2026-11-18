"use client";

import { useTranslations } from "next-intl";
import {
  CircleAlert,
  CircleCheck,
  Code,
  Columns2,
  Flag,
  Hash,
  Lightbulb,
  List,
  ListChecks,
  Loader2,
  Milestone,
  Quote,
  Type,
  Workflow,
} from "lucide-react";
import { cx } from "@/components/courses/ui";

/** One icon per scene type, used by the type picker and the thumbnails' badge. */
export const SCENE_TYPE_ICONS = {
  title: Type,
  bullets: List,
  concept: Lightbulb,
  diagram: Workflow,
  code: Code,
  quote: Quote,
  stat: Hash,
  comparison: Columns2,
  timeline: Milestone,
  summary: ListChecks,
  outro: Flag,
};

const STATUS_STYLE = {
  empty: "bg-paper-sunken text-ink-soft",
  generating: "bg-warm-50 text-warm-800",
  ready: "bg-success/15 text-success",
  failed: "bg-danger/10 text-danger",
  noContent: "bg-paper-sunken text-ink-muted",
};

/** Storyboard status of a lesson ("noContent" when the lesson has nothing to storyboard yet). */
export function StoryboardStatusPill({ status }) {
  const t = useTranslations("Studio.storyboard");
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        STATUS_STYLE[status] ?? STATUS_STYLE.empty,
      )}
    >
      {status === "generating" ? (
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
      ) : status === "ready" ? (
        <CircleCheck className="h-3 w-3" aria-hidden="true" />
      ) : status === "failed" ? (
        <CircleAlert className="h-3 w-3" aria-hidden="true" />
      ) : null}
      {t(`status.${status}`)}
    </span>
  );
}

const KNOWN_REASONS = [
  "unauthenticated",
  "not_found",
  "invalid",
  "not_configured",
  "timeout",
  "unavailable",
  "invalid_output",
  "forbidden",
];

/** Message key of a failed action result. */
export function failureKey(result) {
  if (result?.missing === "content") return "errors.missing_content";
  if (result?.busy) return "errors.busy";
  return `errors.${KNOWN_REASONS.includes(result?.reason) ? result.reason : "unknown"}`;
}

/** Inline alert (danger or notice tone). */
export function Notice({ tone = "danger", children, className }) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx(
        "flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm",
        tone === "danger"
          ? "border-danger/30 bg-danger/10 text-danger"
          : "border-warm-200 bg-warm-50 text-warm-900",
        className,
      )}
    >
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Localized "m:ss" with digits of the UI locale. */
export function useDurationFormat() {
  const t = useTranslations("Studio.storyboard");
  return (totalSec) => {
    const sec = Math.max(0, Math.round(Number(totalSec) || 0));
    return t("duration", { minutes: Math.floor(sec / 60), seconds: sec % 60 });
  };
}
