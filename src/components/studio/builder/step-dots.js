"use client";

import { useTranslations } from "next-intl";
import { cx } from "@/components/courses/ui";
import { LESSON_STEPS } from "@/lib/studio/builder/logic";

const TONE = {
  done: "bg-success",
  working: "animate-pulse bg-warm-500",
  failed: "bg-danger",
  todo: "bg-border-strong",
  locked: "bg-border",
};

/** Four small pills: content, quiz, storyboard, video. */
export function StepDots({ steps }) {
  const t = useTranslations("Studio.builder");
  return (
    <span className="inline-flex items-center gap-1">
      {LESSON_STEPS.map((key) => (
        <span
          key={key}
          title={`${t(`steps.${key}.name`)}: ${t(`state.${steps[key]}`)}`}
          className={cx("h-1.5 w-6 rounded-full", TONE[steps[key]] ?? TONE.todo)}
        />
      ))}
      <span className="sr-only">
        {LESSON_STEPS.map((key) => `${t(`steps.${key}.name`)}: ${t(`state.${steps[key]}`)}`).join(", ")}
      </span>
    </span>
  );
}
