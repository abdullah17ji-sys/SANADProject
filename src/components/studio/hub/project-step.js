"use client";

import { useTranslations } from "next-intl";
import { cx } from "@/components/courses/ui";
import { StepBar } from "@/components/ui/progress";
import { HUB_STEPS, hubStep } from "@/lib/studio/hub-step";

/** "Step x of 5: name" (or "Published") for a project, as the hub and project header say it. */
export function useProjectStepLabel(project) {
  const b = useTranslations("Studio.builder");
  const shell = useTranslations("Studio.shell");
  const where = hubStep(project);
  const label = where.published
    ? shell("stage.published")
    : b("hub.stepOf", {
        n: where.step,
        total: HUB_STEPS.length,
        name: b(`hub.steps.${where.key}`),
      });
  return { where, label };
}

/** The step as text plus the 5-segment bar; the text carries it, not only the colours. */
export function ProjectStep({ project, className }) {
  const { where, label } = useProjectStepLabel(project);
  return (
    <div className={cx("space-y-2", className)}>
      <p className="text-sm font-semibold text-ink">{label}</p>
      <StepBar
        total={HUB_STEPS.length}
        done={where.published ? HUB_STEPS.length : where.step - 1}
        current={where.published ? null : where.step - 1}
        label={label}
        // The text above already says it; the bar is the picture of it.
        aria-hidden="true"
      />
    </div>
  );
}
