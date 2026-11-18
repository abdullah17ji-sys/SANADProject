"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  BookOpenText,
  CalendarDays,
  Clapperboard,
  FileText,
  Languages,
  Lightbulb,
  ListTree,
  Loader2,
  Mic,
  Rocket,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  createStudioProjectAction,
  deleteStudioProjectAction,
} from "@/app/dashboard/studio/actions";
import {
  IntakeFields,
  NotConfiguredNotice,
  ReasonAlert,
} from "@/components/studio/brief/intake-fields";
import arBrief from "@/lib/i18n/messages/studio/ar/brief.json";
import enBrief from "@/lib/i18n/messages/studio/en/brief.json";
import { btnIcon, cx, formatDate } from "@/components/courses/ui";
import { LANGUAGES, LEVELS } from "@/lib/studio/schemas";

const PIPELINE = [
  { key: "brief", icon: FileText },
  { key: "syllabus", icon: ListTree },
  { key: "lessons", icon: BookOpenText },
  { key: "storyboard", icon: Clapperboard },
  { key: "voice", icon: Mic },
  { key: "publish", icon: Rocket },
];

/** Stage badge colours, early -> late in the pipeline. */
const STAGE_TONE = {
  idea: "bg-paper-sunken text-ink-soft",
  brief: "bg-warm-50 text-warm-800",
  syllabus: "bg-warm-100 text-warm-900",
  content: "bg-primary-soft text-primary",
  media: "bg-primary-soft text-primary",
  ready: "bg-green-100 text-green-800",
  published: "bg-green-600 text-white",
  archived: "bg-paper-sunken text-ink-muted",
};

/**
 * /dashboard/studio — hero, the "new course from an idea" form and the instructor's projects.
 * @param {{ configured: boolean, projects: Array<{ id: string, title: string, idea: string,
 *   stage: string, language: string, level: string, updatedAt: string, hasBrief: boolean }> }} props
 */
export function StudioHubView({ configured, projects }) {
  const t = useTranslations("Studio.brief");
  const shell = useTranslations("Studio.shell");

  return (
    <div className="w-full space-y-8 p-4 sm:p-8">
      <section className="shadow-soft relative overflow-hidden rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full bg-warm-100/70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -start-16 -bottom-32 h-72 w-72 rounded-full bg-primary-soft/70 blur-3xl"
        />
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warm-200 bg-warm-50 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-warm-800 uppercase">
            <Wand2 className="h-3 w-3" aria-hidden="true" />
            {shell("title")}
          </span>
          <h1 className="mt-4 font-display text-3xl leading-tight tracking-tight text-ink sm:text-5xl">
            {t("hub.title")}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">
            {t("hub.lead")}
          </p>
        </div>
        <ol
          className="relative mt-8 flex flex-wrap items-center gap-2"
          aria-label={t("hub.pipelineLabel")}
        >
          {PIPELINE.map((step, i) => {
            const Icon = step.icon;
            return (
              <li key={step.key} className="flex items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-paper px-3 py-1.5 text-xs font-semibold text-ink-soft">
                  <Icon
                    className="h-3.5 w-3.5 text-primary"
                    aria-hidden="true"
                  />
                  {t(`hub.pipeline.${step.key}`)}
                </span>
                {i < PIPELINE.length - 1 ? (
                  <ArrowRight
                    className="h-3.5 w-3.5 text-ink-faint rtl:rotate-180"
                    aria-hidden="true"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {!configured ? <NotConfiguredNotice /> : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <NewProjectForm configured={configured} />
        <ProjectList projects={projects} />
      </div>
    </div>
  );
}

function NewProjectForm({ configured }) {
  const t = useTranslations("Studio.brief");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(
    createStudioProjectAction,
    {},
  );
  // null = follow the interface language until the instructor picks one.
  const [values, setValues] = useState(() => ({
    idea: "",
    language: null,
    audience: "",
    level: "beginner",
    targetHours: "",
  }));
  const shown = {
    ...values,
    language: values.language ?? (locale === "en" ? "en" : "ar"),
  };
  // Example ideas in the COURSE language (not the interface language).
  const examples = readExamples(shown.language);
  const pickLanguage = (language) =>
    setValues((v) =>
      v.language === language ? v : { ...v, language, idea: "", audience: "" },
    );
  const errors = state.fields ?? {};

  return (
    <section
      aria-labelledby="studio-new-title"
      className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-paper">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2
            id="studio-new-title"
            className="font-display text-2xl tracking-tight text-ink"
          >
            {t("hub.form.title")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {t("hub.form.subtitle")}
          </p>
        </div>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-semibold text-ink">
          {t("hub.form.languageTitle")}
        </legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {LANGUAGES.map((lang) => {
            const active = shown.language === lang;
            return (
              <label
                key={lang}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  active
                    ? "border-ink bg-ink text-paper"
                    : "border-border bg-paper hover:border-ink/40",
                  pending && "cursor-not-allowed opacity-60",
                )}
              >
                <input
                  type="radio"
                  name="course-language"
                  value={lang}
                  checked={active}
                  onChange={() => pickLanguage(lang)}
                  disabled={pending}
                  className="sr-only"
                />
                <Languages
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  <span className="block text-sm font-semibold">
                    {t(`hub.form.languages.${lang}.name`)}
                  </span>
                  <span
                    className={cx(
                      "mt-0.5 block text-xs leading-relaxed",
                      active ? "text-paper/80" : "text-ink-muted",
                    )}
                  >
                    {t(`hub.form.languages.${lang}.hint`)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-6">
        <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-muted uppercase">
          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
          {t("hub.examples.title")}
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {examples.map((ex) => (
            <li key={ex.label}>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  setValues((v) => ({
                    ...v,
                    idea: ex.idea,
                    audience: ex.audience,
                    level: LEVELS.includes(ex.level) ? ex.level : v.level,
                    targetHours: ex.hours ? String(ex.hours) : v.targetHours,
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-paper px-3 py-1.5 text-start text-xs font-medium text-ink-soft transition-colors hover:border-primary/40 hover:bg-primary-soft/50 hover:text-ink disabled:opacity-50"
              >
                {ex.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <form action={formAction} className="mt-6 space-y-6">
        <IntakeFields
          values={shown}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          errors={errors}
          disabled={pending}
          hideLanguage
        />
        <ReasonAlert
          // Field problems are shown next to the fields; anything else gets the banner.
          reason={
            state.error === "invalid" && Object.keys(errors).length
              ? null
              : (state.error ?? null)
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
            {configured ? t("hub.form.next") : t("hub.form.nextNotConfigured")}
          </p>
          <button
            type="submit"
            disabled={pending || !values.idea.trim()}
            className="shadow-soft inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 className="h-4 w-4" aria-hidden="true" />
            )}
            {pending ? t("hub.form.submitting") : t("hub.form.submit")}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Example ideas from the message file (an array), tolerating a missing/odd value. */
/** Example ideas written in the course language. */
function readExamples(language) {
  const raw = (language === "en" ? enBrief : arBrief)?.hub?.examples?.items;
  return Array.isArray(raw)
    ? raw.filter((e) => e && typeof e.idea === "string")
    : [];
}

function ProjectList({ projects }) {
  const t = useTranslations("Studio.brief");

  return (
    <section aria-labelledby="studio-projects-title" className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="studio-projects-title"
          className="font-display text-2xl tracking-tight text-ink"
        >
          {t("hub.projects.title")}
        </h2>
        {projects.length ? (
          <span className="text-xs font-medium text-ink-muted">
            {t("hub.projects.count", { count: projects.length })}
          </span>
        ) : null}
      </div>

      {projects.length === 0 ? (
        <div className="rounded-[2rem] border border-dashed border-border-strong bg-paper p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-sunken text-ink-muted">
            <Lightbulb className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-semibold text-ink">
            {t("hub.projects.empty")}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {t("hub.projects.emptyBody")}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ProjectCard({ project }) {
  const t = useTranslations("Studio.brief");
  const shell = useTranslations("Studio.shell");
  const locale = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const [pending, startTransition] = useTransition();
  const name = project.title?.trim() || project.idea;
  const href = `/dashboard/studio/${project.id}${project.hasBrief ? "" : "/brief"}`;

  const remove = () =>
    startTransition(async () => {
      setError(null);
      const res = await deleteStudioProjectAction(project.id);
      if (res?.error) {
        setError(res.error);
        setConfirming(false);
      }
    });

  return (
    <li
      className={cx(
        "group shadow-soft relative rounded-[1.5rem] border border-border bg-paper-raised p-5 transition-colors hover:border-border-strong",
        pending && "opacity-60",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cx(
                "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                STAGE_TONE[project.stage] ?? STAGE_TONE.idea,
              )}
            >
              {shell(`stage.${project.stage}`)}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <Languages className="h-3 w-3" aria-hidden="true" />
              {t(`intake.languages.${project.language === "en" ? "en" : "ar"}`)}
            </span>
            {LEVELS.includes(project.level) ? (
              <span className="text-[11px] font-medium text-ink-muted">
                · {t(`levels.${project.level}`)}
              </span>
            ) : null}
          </div>
          <h3 className="mt-2 text-[15px] leading-snug font-semibold text-ink">
            <Link
              href={href}
              dir="auto"
              className="line-clamp-2 break-words after:absolute after:inset-0 after:rounded-[1.5rem] after:content-[''] focus-visible:outline-none"
            >
              {name}
            </Link>
          </h3>
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            {t("hub.projects.updated", {
              date: formatDate(project.updatedAt, locale),
            })}
          </p>
        </div>

        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {confirming ? (
            <>
              <button
                type="button"
                onClick={remove}
                disabled={pending}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-danger px-3 text-xs font-semibold text-danger-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {pending ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {t("hub.projects.confirmDelete")}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={pending}
                className="inline-flex h-8 items-center rounded-full px-3 text-xs font-medium text-ink-soft hover:bg-paper-sunken hover:text-ink"
              >
                {t("hub.projects.cancel")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={cx(btnIcon, "hover:text-danger")}
              aria-label={t("hub.projects.delete", { name: name.slice(0, 80) })}
              title={t("hub.projects.deleteShort")}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {confirming ? (
        <p className="relative z-10 mt-3 text-xs leading-relaxed text-danger">
          {t("hub.projects.deleteWarning")}
        </p>
      ) : null}
      {error ? (
        <ReasonAlert reason={error} className="relative z-10 mt-3" />
      ) : null}
    </li>
  );
}
