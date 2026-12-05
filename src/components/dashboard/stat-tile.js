import { card, cx } from "@/components/courses/ui";

/** Icon + big number + label, used on the home dashboards and My learning. */
export function StatTile({ icon: Icon, value, label, hint }) {
  return (
    <div className={card}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-2xl font-semibold text-ink tabular-nums">
            {value}
          </p>
          <p className="text-[13px] leading-snug text-ink-soft">{label}</p>
        </div>
      </div>
      {hint ? <p className="mt-2 text-[12px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

const STAT_TONES = {
  warm: "bg-warm-100 text-warm-800",
  soft: "bg-warm-50 text-warm-800",
  green: "bg-primary-soft text-primary",
};

/** Rounded stat card with the label above a large number (Students pages). */
export function StatCard({ icon: Icon, tone = "soft", label, value, hint }) {
  return (
    <div className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-5">
      <div className="flex items-start justify-between gap-3">
        <span
          className={cx(
            "flex h-10 w-10 items-center justify-center rounded-full",
            STAT_TONES[tone],
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 text-end">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
            {label}
          </p>
          <p className="mt-1 font-display text-3xl text-ink tabular-nums">
            {value}
          </p>
        </div>
      </div>
      {hint ? <p className="mt-2 text-[11px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}
