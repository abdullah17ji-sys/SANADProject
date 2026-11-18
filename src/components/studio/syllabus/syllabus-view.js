"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, FileText, ListTree, PenLine, Sparkles, Target } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { newModule } from "@/lib/studio/syllabus/outline";
import { SyllabusEditor } from "@/components/studio/syllabus/syllabus-editor";
import { GeneratePanel } from "@/components/studio/syllabus/generate-panel";
import { useFormatMinutes } from "@/components/studio/syllabus/shared";

/**
 * Syllabus tab. Three states: no brief yet (points to the Brief tab), no syllabus yet
 * (generate with AI or start by hand), and the outline editor.
 *
 * @param {{
 *   projectId: string,
 *   brief: { title: string, level: string, estimatedHours: number, outcomes: string[] } | null,
 *   initialSyllabus: object | null,
 *   contentLessonIds: string[],
 *   aiConfigured: boolean,
 * }} props
 */
export function SyllabusView({ projectId, brief, initialSyllabus, contentLessonIds, aiConfigured }) {
  const t = useTranslations("Studio.syllabus");
  const [syllabus, setSyllabus] = useState(initialSyllabus);
  // "Start by hand" opens the editor on an unsaved one-module skeleton.
  const [manual, setManual] = useState(null);
  // What the first generation did (phases, reviewer notes), shown above the new outline.
  const [report, setReport] = useState(null);

  if (!brief) {
    return (
      <EmptyCard
        icon={FileText}
        title={t("noBrief.title")}
        body={t("noBrief.body")}
        action={
          <Link
            href={`/dashboard/studio/${projectId}/brief`}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90"
          >
            {t("noBrief.cta")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        }
      />
    );
  }

  if (syllabus || manual) {
    return (
      <SyllabusEditor
        projectId={projectId}
        brief={brief}
        initialSyllabus={syllabus}
        initialDraft={syllabus ?? manual}
        initialReport={report}
        contentLessonIds={contentLessonIds}
        aiConfigured={aiConfigured}
        onReplaced={setSyllabus}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-[2rem] border border-border bg-paper-raised shadow-soft">
        <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-warm-50 text-warm-800">
              <ListTree className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h2 className="font-display text-2xl leading-tight text-ink sm:text-3xl">{t("start.title")}</h2>
              <p className="max-w-prose text-sm leading-relaxed text-ink-soft">{t("start.body")}</p>
            </div>
            <GeneratePanel
              projectId={projectId}
              aiConfigured={aiConfigured}
              mode="first"
              onGenerated={(result) => {
                setReport({ phases: result.phases, critique: result.critique });
                setSyllabus(result.syllabus);
              }}
            />
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5 text-sm text-ink-muted">
              <span>{t("start.orManual")}</span>
              <button
                type="button"
                onClick={() =>
                  setManual({
                    modules: [newModule({ modules: [] }, { title: t("newModuleTitle", { n: 1 }), lessonTitle: t("newLessonTitle") })],
                    finalProject: "",
                  })
                }
                className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 font-semibold text-ink transition-colors hover:bg-paper-sunken"
              >
                <PenLine className="h-4 w-4" aria-hidden="true" />
                {t("start.manual")}
              </button>
            </div>
          </div>
          <BriefSummary brief={brief} />
        </div>
      </section>
    </div>
  );
}

function BriefSummary({ brief }) {
  const t = useTranslations("Studio.syllabus");
  const formatMinutes = useFormatMinutes();
  return (
    <aside className="space-y-4 rounded-[1.5rem] bg-paper-sunken p-5 sm:p-6">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase">{t("start.fromBrief")}</p>
      <p className="font-display text-lg leading-snug text-ink">{brief.title}</p>
      <dl className="flex flex-wrap gap-2 text-xs">
        <div className="rounded-full bg-paper-raised px-3 py-1 text-ink-soft">
          <dt className="sr-only">{t("start.level")}</dt>
          <dd>{t(`levels.${brief.level}`)}</dd>
        </div>
        <div className="rounded-full bg-paper-raised px-3 py-1 text-ink-soft">
          <dt className="sr-only">{t("start.target")}</dt>
          <dd>{formatMinutes(brief.estimatedHours * 60)}</dd>
        </div>
      </dl>
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Target className="h-3.5 w-3.5" aria-hidden="true" />
          {t("start.outcomes", { count: brief.outcomes.length })}
        </p>
        <ol className="space-y-1.5 text-sm text-ink-soft">
          {brief.outcomes.map((o, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paper-raised text-[11px] font-semibold text-ink-muted">
                {i + 1}
              </span>
              <span className="min-w-0 break-words">{o}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="flex items-start gap-1.5 text-xs text-ink-muted">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {t("start.howItWorks")}
      </p>
    </aside>
  );
}

export function EmptyCard({ icon: Icon, title, body, action, tone }) {
  return (
    <div
      className={cx(
        "flex flex-col items-center rounded-[2rem] border border-dashed border-border bg-paper-raised px-6 py-14 text-center",
        tone,
      )}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warm-50 text-warm-800">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-4 font-display text-xl text-ink">{title}</p>
      <p className="mt-1 max-w-md text-sm text-ink-muted">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
