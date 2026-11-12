"use client";

import { useTranslations } from "next-intl";
import { cx } from "@/components/courses/ui";

const STYLES = {
  draft: "bg-paper-sunken text-ink-soft",
  published: "bg-success/15 text-success",
  archived: "bg-warning/15 text-warning",
};

/** Status is also written out in text, never conveyed by colour alone. */
export function StatusBadge({ status }) {
  const t = useTranslations("Courses");
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        STYLES[status] ?? STYLES.draft,
      )}
    >
      {t(`status.${status}`)}
    </span>
  );
}
