"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  BookOpenText,
  FileText,
  Lightbulb,
  ListTree,
  Loader2,
  Mic,
  Rocket,
  Trash2,
  Wand2,
} from "lucide-react";
import { deleteStudioProjectAction } from "@/app/dashboard/studio/actions";
import {
  NotConfiguredNotice,
  ReasonAlert,
} from "@/components/studio/brief/intake-fields";
import { ProjectStep } from "@/components/studio/hub/project-step";
import { StartForm } from "@/components/studio/hub/start-form";
import { btnIcon, cx, formatDate } from "@/components/courses/ui";
import { Button } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/section-head";
import { EmptyCard } from "@/components/ui/states";
import { HUB_STEPS } from "@/lib/studio/hub-step";
import { LEVELS } from "@/lib/studio/schemas";

const STEP_ICONS = {
  brief: FileText,
  syllabus: ListTree,
  lessons: BookOpenText,
  media: Mic,
  publish: Rocket,
};

/**
 * /dashboard/studio (76:431 / 76:675): headline, the 5 Studio steps, the start form and the
 * instructor's projects, each placed on a step.
 * @param {{ configured: boolean, courses: Array<object>, projects: Array<{ id: string,
 *   title: string, idea: string, stage: string, language: string, level: string,
 *   updatedAt: string, hasBrief: boolean }> }} props
 */
export function StudioHubView({ configured, projects, courses }) {
  const t = useTranslations("Studio.brief");
  const b = useTranslations("Studio.builder");

  return (
    <div className="w-full space-y-10 p-4 sm:p-8">
      <header className="border-b-[3px] border-ink pb-6">
        <h1 className="max-w-4xl font-display text-4xl leading-tight text-ink sm:text-6xl">
          {b("hub.title")}
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink-soft sm:text-lg">
          {b("hub.lead")}
        </p>
      </header>

      <ol
        aria-label={t("hub.pipelineLabel")}
        className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        {HUB_STEPS.map((key, i) => {
          const Icon = STEP_ICONS[key];
          const first = i === 0;
          return (
            <li
              key={key}
              data-surface={first ? "green" : undefined}
              className={cx(
                "flex min-h-28 flex-col justify-between gap-3 rounded-2xl border-2 p-4",
                first
                  ? "border-transparent bg-surface-green text-white"
                  : "border-border bg-paper-raised text-ink",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={cx(
                    "font-display text-3xl leading-none tabular-nums",
                    first ? "text-warm" : "text-ink",
                  )}
                >
                  {i + 1}
                </span>
                <Icon
                  className={cx(
                    "h-5 w-5 shrink-0",
                    first ? "text-white" : "text-ink-soft",
                  )}
                  aria-hidden="true"
                />
              </div>
              <span className="text-sm font-bold">{b(`hub.steps.${key}`)}</span>
            </li>
          );
        })}
      </ol>

      {!configured ? <NotConfiguredNotice /> : null}

      <div className="max-w-4xl">
        <StartForm courses={courses} configured={configured} />
      </div>

      <ProjectList projects={projects} />
    </div>
  );
}

function ProjectList({ projects }) {
  const t = useTranslations("Studio.brief");

  return (
    <section className="space-y-2">
      <SectionHead
        title={t("hub.projects.title")}
        meta={
          projects.length
            ? t("hub.projects.count", { count: projects.length })
            : null
        }
      />
      {projects.length === 0 ? (
        <EmptyCard
          icon={Lightbulb}
          title={t("hub.projects.empty")}
          body={t("hub.projects.emptyBody")}
          className="mt-4"
        />
      ) : (
        <ul className="divide-y divide-border">
          {projects.map((p) => (
            <ProjectRow key={p.id} project={p} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ProjectRow({ project }) {
  const t = useTranslations("Studio.brief");
  const b = useTranslations("Studio.builder");
  const locale = useLocale();
  const titleId = useId();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const [pending, startTransition] = useTransition();
  const warningId = useId();
  const trashRef = useRef(null);
  const confirmRef = useRef(null);
  // Set when the confirm panel closes, so focus goes back to the trash button
  // instead of dropping to the page.
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (confirming) {
      confirmRef.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      trashRef.current?.focus();
    }
  }, [confirming]);

  const closeConfirm = () => {
    restoreFocus.current = true;
    setConfirming(false);
  };
  const name = project.title?.trim() || project.idea;
  const href = `/dashboard/studio/${project.id}`;
  const facts = [
    t(`intake.languages.${project.language === "en" ? "en" : "ar"}`),
    LEVELS.includes(project.level) ? t(`levels.${project.level}`) : null,
    t("hub.projects.updated", {
      date: formatDate(project.updatedAt, locale),
    }),
  ].filter(Boolean);

  const remove = () =>
    startTransition(async () => {
      setError(null);
      const res = await deleteStudioProjectAction(project.id);
      if (res?.error) {
        setError(res.error);
        closeConfirm();
      }
    });

  return (
    <li className={cx("py-4", pending && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Wand2 className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h3
            id={titleId}
            dir="auto"
            className="line-clamp-2 font-display text-xl break-words text-ink"
          >
            {name}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">{facts.join(" - ")}</p>
        </div>
        <ProjectStep project={project} className="w-full sm:w-56" />
        <div className="flex shrink-0 items-center gap-2">
          <Button kind="outline" href={href} aria-describedby={titleId}>
            {b("hub.continue")}
            <ArrowRight
              className="h-4 w-4 rtl:-scale-x-100"
              aria-hidden="true"
            />
          </Button>
          {confirming ? null : (
            <button
              ref={trashRef}
              type="button"
              onClick={() => setConfirming(true)}
              className={cx(btnIcon, "text-ink-soft hover:text-danger")}
              aria-label={t("hub.projects.delete", { name: name.slice(0, 80) })}
              title={t("hub.projects.deleteShort")}
            >
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {confirming ? (
        <div
          role="group"
          aria-labelledby={warningId}
          className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-danger/10 p-4"
        >
          <p id={warningId} className="flex-1 basis-64 text-sm text-danger">
            {t("hub.projects.deleteWarning")}
          </p>
          <button
            ref={confirmRef}
            type="button"
            onClick={remove}
            disabled={pending}
            className="btn-danger"
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {t("hub.projects.confirmDelete")}
          </button>
          <button
            type="button"
            onClick={closeConfirm}
            disabled={pending}
            className="btn-secondary"
          >
            {t("hub.projects.cancel")}
          </button>
        </div>
      ) : null}
      {error ? <ReasonAlert reason={error} className="mt-3" /> : null}
    </li>
  );
}
