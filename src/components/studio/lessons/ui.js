"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { FAILURE_REASONS } from "@/lib/studio/lessons/status";

/** Class strings shared by the Lessons screens (AI Studio look: big rounded cards, ink buttons). */
export const panel = "rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7";

export const btnInk =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";

export const btnGhost =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-paper-raised px-4 text-sm font-semibold text-ink transition-colors hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-40";

export const btnSmall =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border bg-paper-raised px-3 text-xs font-semibold text-ink transition-colors hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-40";

export const field =
  "w-full rounded-2xl border border-border bg-paper px-3.5 py-2.5 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-primary/60 aria-[invalid=true]:border-danger disabled:opacity-60";

const STATUS_STYLE = {
  empty: { icon: Circle, className: "border-border bg-paper-sunken text-ink-muted" },
  generating: { icon: Loader2, className: "border-warm-200 bg-warm-50 text-warm-800", spin: true },
  ready: { icon: CheckCircle2, className: "border-success/30 bg-success/10 text-success" },
  failed: { icon: XCircle, className: "border-danger/30 bg-danger/10 text-danger" },
};

/** content_status chip. */
export function StatusChip({ status, className }) {
  const t = useTranslations("Studio.lessons");
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.empty;
  const Icon = style.icon;
  return (
    <span
      className={cx(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold",
        style.className,
        className,
      )}
    >
      <Icon className={cx("h-3 w-3", style.spin && "animate-spin")} aria-hidden="true" />
      {t(`status.${status in STATUS_STYLE ? status : "empty"}`)}
    </span>
  );
}

/** Inline notice (warning / error / info). */
export function Notice({ tone = "warning", title, children, action, role }) {
  const tones = {
    warning: "border-warm-200 bg-warm-50 text-warm-900",
    danger: "border-danger/30 bg-danger/10 text-danger",
    info: "border-border bg-paper-sunken text-ink-soft",
  };
  return (
    <div
      role={role ?? (tone === "danger" ? "alert" : "status")}
      className={cx("flex flex-wrap items-start gap-3 rounded-2xl border px-4 py-3 text-sm", tones[tone])}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="leading-relaxed">{children}</div> : null}
      </div>
      {action ?? null}
    </div>
  );
}

/** Message for a service failure reason. */
export function useReasonText() {
  const t = useTranslations("Studio.lessons");
  return (reason) =>
    t(`errors.${reason === "interrupted" || FAILURE_REASONS.includes(reason) ? reason : "unknown"}`);
}

/** Current time, refreshed every `intervalMs` (stale "generating" detection). */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
