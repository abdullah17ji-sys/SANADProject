"use client";

import { useTranslations } from "next-intl";
import { Check, Loader2, Lock, X } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { LESSON_STEPS } from "@/lib/studio/builder/logic";

// Each state has its own shape as well as its colour (WCAG 1.4.1): a check, a
// spinner, a cross, an empty ring and a lock.
const LOOK = {
  done: { tone: "bg-success text-success-foreground", Icon: Check },
  working: {
    tone: "bg-warm-500 text-warm-foreground",
    Icon: Loader2,
    spin: true,
  },
  failed: { tone: "bg-danger text-danger-foreground", Icon: X },
  todo: { tone: "border-2 border-border-strong", Icon: null },
  locked: { tone: "bg-paper-sunken text-ink-muted", Icon: Lock },
};

/** One small marker per lesson step (LESSON_STEPS). */
export function StepDots({ steps }) {
  const t = useTranslations("Studio.builder");
  return (
    <span className="inline-flex items-center gap-1">
      {LESSON_STEPS.map((key) => {
        const state = LOOK[steps[key]] ? steps[key] : "todo";
        const { tone, Icon, spin } = LOOK[state];
        return (
          <span
            key={key}
            data-state={state}
            title={`${t(`steps.${key}.name`)}: ${t(`state.${steps[key]}`)}`}
            className={cx(
              "inline-flex h-5 w-5 items-center justify-center rounded-full",
              tone,
            )}
          >
            {Icon ? (
              <Icon
                className={cx(
                  "h-3 w-3",
                  spin && "animate-spin motion-reduce:animate-none",
                )}
                strokeWidth={3}
                aria-hidden="true"
              />
            ) : null}
          </span>
        );
      })}
      <span className="sr-only">
        {LESSON_STEPS.map(
          (key) => `${t(`steps.${key}.name`)}: ${t(`state.${steps[key]}`)}`,
        ).join(", ")}
      </span>
    </span>
  );
}
