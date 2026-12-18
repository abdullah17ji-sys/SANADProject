"use client";

import { useTranslations } from "next-intl";
import { Tag } from "@/components/ui/tag";

// Warning is a fill only; archived reads in gold text on the soft gold tint.
const TONES = {
  draft: "neutral",
  published: "green",
  archived: "gold",
};

/** Status is also written out in text, never conveyed by colour alone. */
export function StatusBadge({ status, tone, className }) {
  const t = useTranslations("Courses");
  return (
    <Tag tone={tone ?? TONES[status] ?? "neutral"} className={className}>
      {t(`status.${status}`)}
    </Tag>
  );
}
