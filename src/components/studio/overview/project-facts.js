"use client";

import { useTranslations } from "next-intl";
import { BarChart3, Clock, Globe2, Hourglass, Layers, ListOrdered, Users } from "lucide-react";

/**
 * Language, level, audience and size of the course.
 * @param {{ facts: ReturnType<typeof import("@/lib/studio/pipeline/overview").projectFacts> }} props
 */
export function ProjectFacts({ facts }) {
  const t = useTranslations("Studio.overview.facts");
  const hours = Math.floor(facts.minutes / 60);
  const minutes = facts.minutes % 60;
  const duration =
    facts.minutes <= 0
      ? t("none")
      : hours > 0
        ? t("durationHM", { hours, minutes })
        : t("durationM", { minutes });

  const rows = [
    { key: "language", icon: Globe2, value: t(`languages.${facts.language}`) },
    { key: "level", icon: BarChart3, value: t(`levels.${facts.level}`) },
    { key: "modules", icon: Layers, value: facts.modules || t("none") },
    { key: "lessons", icon: ListOrdered, value: facts.lessons || t("none") },
    { key: "duration", icon: Clock, value: duration },
    ...(facts.estimatedHours
      ? [{ key: "estimated", icon: Hourglass, value: t("hours", { hours: facts.estimatedHours }) }]
      : []),
  ];

  return (
    <section
      aria-labelledby="studio-facts-title"
      className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-6"
    >
      <h2 id="studio-facts-title" className="font-display text-xl tracking-tight text-ink">
        {t("title")}
      </h2>
      <dl className="mt-4 divide-y divide-border">
        {rows.map(({ key, icon: Icon, value }) => (
          <div key={key} className="flex items-center justify-between gap-3 py-2.5">
            <dt className="inline-flex items-center gap-2 text-sm text-ink-muted">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t(key)}
            </dt>
            <dd className="text-sm font-semibold text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {facts.audience ? (
        <div className="mt-3 rounded-2xl bg-paper-sunken p-3.5">
          <p className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {t("audience")}
          </p>
          <p className="mt-1 text-sm leading-relaxed break-words text-ink-soft">{facts.audience}</p>
        </div>
      ) : null}
    </section>
  );
}
