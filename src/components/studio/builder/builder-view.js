"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
} from "lucide-react";
import { addLessonAction, removeLessonAction, suggestLessonAction } from "@/app/dashboard/studio/[projectId]/builder-actions";
import { NotConfiguredNotice } from "@/components/studio/brief/intake-fields";
import { btnIcon, cx, input, label } from "@/components/courses/ui";
import { LESSON_KINDS, LESSON_STEPS, DEFAULT_LESSON_MINUTES } from "@/lib/studio/builder/logic";
import { StepDots } from "./step-dots";

const card = "shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8";

/**
 * Project page: the course's lessons, built ONE AT A TIME. Each lesson opens its own workspace
 * (content -> quiz -> storyboard -> video -> publish); the next lesson is added when ready.
 */
export function BuilderView({ data, aiConfigured }) {
  const t = useTranslations("Studio.builder");
  const { project, course, lessons } = data;
  const base = `/dashboard/studio/${project.id}`;
  const current = lessons.find((l) => l.next !== null) ?? null;

  return (
    <div className="space-y-6">
      {!aiConfigured ? <NotConfiguredNotice /> : null}

      <section className={cx(card, "flex flex-wrap items-center justify-between gap-4")}>
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{t("course.eyebrow")}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">
            <span dir="auto" className="break-words">
              {course?.title ?? project.title}
            </span>
            {course ? (
              <span className="rounded-full bg-paper-sunken px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft">
                {t(`course.status.${course.status}`)}
              </span>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {t("course.summary", {
              count: lessons.length,
              done: lessons.filter((l) => l.next === null).length,
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {course ? (
            <Link
              href={`/dashboard/courses/${course.id}`}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-sunken"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t("course.open")}
            </Link>
          ) : null}
          <Link
            href={`${base}/publish`}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90"
          >
            <Rocket className="h-4 w-4" aria-hidden="true" />
            {t("course.publish")}
          </Link>
        </div>
      </section>

      {current ? (
        <Link
          href={`${base}/build/${current.id}`}
          className="flex items-center justify-between gap-4 rounded-2xl border border-warm-200 bg-warm-50 px-5 py-4 text-warm-900 hover:border-warm-300"
        >
          <span className="min-w-0">
            <span className="block text-xs font-semibold tracking-wide uppercase">{t("continue.eyebrow")}</span>
            <span className="mt-0.5 block truncate text-sm font-semibold" dir="auto">
              {current.number} · {current.title} — {t(`steps.${current.next}.name`)}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
        </Link>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <LessonList base={base} projectId={project.id} lessons={lessons} />
        <AddLesson projectId={project.id} base={base} hasLessons={lessons.length > 0} aiConfigured={aiConfigured} />
      </div>
    </div>
  );
}

function LessonList({ base, projectId, lessons }) {
  const t = useTranslations("Studio.builder");
  if (!lessons.length) {
    return (
      <section className="rounded-[2rem] border border-dashed border-border-strong bg-paper p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-sunken text-ink-muted">
          <BookOpen className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="mt-4 text-sm font-semibold text-ink">{t("list.emptyTitle")}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t("list.emptyBody")}</p>
      </section>
    );
  }

  const sectioned = lessons.some((l) => l.moduleKey !== lessons[0].moduleKey);
  return (
    <section aria-labelledby="builder-lessons" className="space-y-3">
      <h2 id="builder-lessons" className="font-display text-2xl tracking-tight text-ink">
        {t("list.title")}
      </h2>
      <ol className="space-y-3">
        {lessons.map((lesson, i) => {
          const header = sectioned && (i === 0 || lessons[i - 1].moduleKey !== lesson.moduleKey);
          return (
            <li key={lesson.id}>
              {header ? (
                <p className="mb-2 mt-4 text-xs font-semibold tracking-wide text-ink-muted uppercase" dir="auto">
                  {lesson.moduleTitle}
                </p>
              ) : null}
              <LessonRow base={base} projectId={projectId} lesson={lesson} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function LessonRow({ base, projectId, lesson }) {
  const t = useTranslations("Studio.builder");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);
  const complete = lesson.next === null;

  const remove = () =>
    startTransition(async () => {
      const res = await removeLessonAction(projectId, lesson.key);
      if (!res.ok) setError(res.reason);
      else router.refresh();
    });

  return (
    <div className={cx("shadow-soft relative rounded-[1.5rem] border border-border bg-paper-raised p-4 sm:p-5", pending && "opacity-60")}>
      <div className="flex items-start gap-3">
        <span
          className={cx(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tabular-nums",
            complete ? "bg-success/10 text-success" : "bg-paper-sunken text-ink-soft",
          )}
        >
          {complete ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : lesson.number}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            href={`${base}/build/${lesson.id}`}
            dir="auto"
            className="block text-[15px] leading-snug font-semibold break-words text-ink after:absolute after:inset-0 after:rounded-[1.5rem] after:content-['']"
          >
            {lesson.title}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <StepDots steps={lesson.steps} />
            <span className="text-xs text-ink-muted">
              {complete ? t("list.complete") : t("list.progress", { done: lesson.done, total: LESSON_STEPS.length })}
            </span>
            {lesson.hasPublished ? (
              <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-800">
                {t("list.published")}
              </span>
            ) : null}
          </div>
        </div>
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {confirming ? (
            <>
              <button
                type="button"
                onClick={remove}
                disabled={pending}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-danger px-3 text-xs font-semibold text-danger-foreground hover:opacity-90"
              >
                {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                {t("list.confirmDelete")}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="inline-flex h-8 items-center rounded-full px-3 text-xs font-medium text-ink-soft hover:bg-paper-sunken"
              >
                {t("list.cancel")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={cx(btnIcon, "hover:text-danger")}
              aria-label={t("list.delete", { title: lesson.title.slice(0, 80) })}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {confirming ? <p className="relative z-10 mt-3 text-xs text-danger">{t("list.deleteWarning")}</p> : null}
      {error ? <p role="alert" className="relative z-10 mt-3 text-xs text-danger">{t(`errors.${error}`)}</p> : null}
    </div>
  );
}

const EMPTY = { title: "", notes: "", kind: "lecture", durationMinutes: String(DEFAULT_LESSON_MINUTES), newSection: false, sectionTitle: "" };

function AddLesson({ projectId, base, hasLessons, aiConfigured }) {
  const t = useTranslations("Studio.builder");
  const router = useRouter();
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [suggesting, startSuggest] = useTransition();
  const [adding, startAdd] = useTransition();
  const busy = suggesting || adding;
  const set = (patch) => setValues((v) => ({ ...v, ...patch }));

  const suggest = () =>
    startSuggest(async () => {
      setError(null);
      const res = await suggestLessonAction(projectId, values.notes && !values.title ? values.notes : "");
      if (!res.ok) return setError(res.reason);
      const s = res.suggestion;
      set({
        title: s.title,
        notes: [s.notes, ...s.objectives.map((o) => `• ${o}`)].filter(Boolean).join("\n").slice(0, 1000),
        kind: s.kind,
        durationMinutes: String(s.durationMinutes),
      });
    });

  const add = (e) => {
    e.preventDefault();
    startAdd(async () => {
      setError(null);
      const res = await addLessonAction(projectId, {
        title: values.title,
        notes: values.notes,
        kind: values.kind,
        durationMinutes: values.durationMinutes,
        sectionTitle: values.newSection ? values.sectionTitle : "",
      });
      if (!res.ok) return setError(res.detail === "section_full" || res.detail === "too_many_sections" ? res.detail : res.reason);
      setValues(EMPTY);
      router.push(`${base}/build/${res.lessonId}`);
    });
  };

  return (
    <section aria-labelledby="builder-add" className={card}>
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-paper">
          <Plus className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2 id="builder-add" className="font-display text-2xl tracking-tight text-ink">
            {hasLessons ? t("add.titleNext") : t("add.titleFirst")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t("add.subtitle")}</p>
        </div>
      </div>

      <form onSubmit={add} className="mt-6 space-y-4">
        <div>
          <label htmlFor="builder-title" className={label}>
            {t("add.lessonTitle")}
          </label>
          <input
            id="builder-title"
            required
            maxLength={300}
            dir="auto"
            value={values.title}
            onChange={(e) => set({ title: e.target.value })}
            disabled={busy}
            placeholder={t("add.lessonTitlePlaceholder")}
            className={cx(input, "h-10")}
          />
        </div>
        <div>
          <label htmlFor="builder-notes" className={label}>
            {t("add.notes")} <span className="font-normal text-ink-muted">{t("add.optional")}</span>
          </label>
          <textarea
            id="builder-notes"
            rows={4}
            maxLength={1000}
            dir="auto"
            value={values.notes}
            onChange={(e) => set({ notes: e.target.value })}
            disabled={busy}
            placeholder={t("add.notesPlaceholder")}
            className={cx(input, "resize-y py-3 leading-relaxed")}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="builder-kind" className={label}>
              {t("add.kind")}
            </label>
            <select
              id="builder-kind"
              value={values.kind}
              onChange={(e) => set({ kind: e.target.value })}
              disabled={busy}
              className={cx(input, "h-10")}
            >
              {LESSON_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="builder-minutes" className={label}>
              {t("add.minutes")}
            </label>
            <input
              id="builder-minutes"
              type="number"
              min={1}
              max={240}
              value={values.durationMinutes}
              onChange={(e) => set({ durationMinutes: e.target.value })}
              disabled={busy}
              className={cx(input, "h-10")}
            />
          </div>
        </div>
        {/* The first lesson can name its section too (otherwise the section takes the course name). */}
        {(
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={values.newSection}
                onChange={(e) => set({ newSection: e.target.checked })}
                disabled={busy}
                className="h-4 w-4 accent-current"
              />
              {hasLessons ? t("add.newSection") : t("add.nameSection")}
            </label>
            {values.newSection ? (
              <input
                aria-label={t("add.sectionTitle")}
                maxLength={300}
                dir="auto"
                required
                value={values.sectionTitle}
                onChange={(e) => set({ sectionTitle: e.target.value })}
                disabled={busy}
                placeholder={t("add.sectionTitle")}
                className={cx(input, "h-10")}
              />
            ) : null}
          </div>
        )}

        {error ? (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {t(`errors.${error}`)}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <button
            type="button"
            onClick={suggest}
            disabled={busy || !aiConfigured}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-50"
          >
            {suggesting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
            {suggesting ? t("add.suggesting") : hasLessons ? t("add.suggestNext") : t("add.suggestFirst")}
          </button>
          <button
            type="submit"
            disabled={busy || !values.title.trim()}
            className="shadow-soft inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {adding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />}
            {t("add.submit")}
          </button>
        </div>
      </form>
    </section>
  );
}
