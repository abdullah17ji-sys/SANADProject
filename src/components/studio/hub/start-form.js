"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  BookPlus,
  FolderOpen,
  Lightbulb,
  Loader2,
  Sparkles,
} from "lucide-react";
import { IdeaForm } from "./idea-form";
import { startStudioProjectAction } from "@/app/dashboard/studio/actions";
import { cx, input, label } from "@/components/courses/ui";
import { LANGUAGES, LEVELS } from "@/lib/studio/schemas";

/**
 * Hub "start" card: build lessons for one of the instructor's courses, or quick-create a new
 * course (just a title). Both open the project's lesson list, where lessons are added one by one.
 * @param {{ courses: Array<{ id: string, title: string, status: string, language: string, projectId: string | null }> }} props
 */
export function StartForm({ courses, configured }) {
  const t = useTranslations("Studio.builder.start");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(
    startStudioProjectAction,
    {},
  );
  const prev = state.values ?? {};
  const [source, setSource] = useState(
    prev.source ?? (courses.length ? "existing" : "new"),
  );
  const [courseId, setCourseId] = useState(
    prev.courseId ?? courses[0]?.id ?? "",
  );
  const [title, setTitle] = useState(prev.title ?? "");
  const picked = courses.find((c) => c.id === courseId);
  const [language, setLanguage] = useState(
    prev.language ||
      (source === "existing" && picked
        ? picked.language
        : locale === "en"
          ? "en"
          : "ar"),
  );
  const [level, setLevel] = useState(prev.level || "beginner");

  const pickCourse = (id) => {
    setCourseId(id);
    const c = courses.find((x) => x.id === id);
    if (c) setLanguage(c.language);
  };
  const ready =
    source === "existing" ? Boolean(courseId) : Boolean(title.trim());
  const reopening = source === "existing" && picked?.projectId;

  const sources = [
    { key: "existing", icon: FolderOpen, disabled: courses.length === 0 },
    { key: "new", icon: BookPlus, disabled: false },
    { key: "idea", icon: Lightbulb, disabled: false },
  ];

  return (
    <section
      aria-labelledby="studio-start-title"
      className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-paper">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2
            id="studio-start-title"
            className="font-display text-2xl tracking-tight text-ink"
          >
            {t("title")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {t("subtitle")}
          </p>
        </div>
      </div>

      <div className="mt-6">
        <fieldset>
          <legend className={label}>{t("sourceTitle")}</legend>
          <div className="mt-1 grid gap-3 sm:grid-cols-3">
            {sources.map(({ key, icon: Icon, disabled }) => {
              const active = source === key;
              return (
                <label
                  key={key}
                  className={cx(
                    "flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    active
                      ? "border-ink bg-ink text-paper"
                      : "border-border bg-paper hover:border-ink/40",
                    (disabled || pending) && "cursor-not-allowed opacity-50",
                  )}
                >
                  <input
                    type="radio"
                    name="source-choice"
                    value={key}
                    checked={active}
                    disabled={disabled || pending}
                    onChange={() => setSource(key)}
                    className="sr-only"
                  />
                  <Icon
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <span className="block text-sm font-semibold">
                      {t(`sources.${key}.name`)}
                    </span>
                    <span
                      className={cx(
                        "mt-0.5 block text-xs leading-relaxed",
                        active ? "text-paper/80" : "text-ink-muted",
                      )}
                    >
                      {key === "existing" && disabled
                        ? t("sources.existing.none")
                        : t(`sources.${key}.hint`)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>

      {source === "idea" ? (
        <div className="mt-6">
          <IdeaForm configured={configured} />
        </div>
      ) : (
        <form action={formAction} className="mt-6 space-y-6">
          <input type="hidden" name="source" value={source} />

          {source === "existing" ? (
            <div>
              <label htmlFor="studio-start-course" className={label}>
                {t("course")}
              </label>
              <select
                id="studio-start-course"
                name="courseId"
                value={courseId}
                onChange={(e) => pickCourse(e.target.value)}
                disabled={pending}
                className={cx(input, "h-10")}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                    {c.projectId ? ` — ${t("inStudio")}` : ""}
                  </option>
                ))}
              </select>
              {reopening ? (
                <p className="mt-1.5 text-xs text-ink-muted">
                  {t("reopenHint")}
                </p>
              ) : null}
            </div>
          ) : (
            <div>
              <label htmlFor="studio-start-name" className={label}>
                {t("name")}
              </label>
              <input
                id="studio-start-name"
                name="title"
                required
                maxLength={200}
                dir="auto"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={pending}
                placeholder={t("namePlaceholder")}
                className={cx(input, "h-10")}
              />
              <p className="mt-1.5 text-xs text-ink-muted">{t("nameHint")}</p>
            </div>
          )}

          {reopening ? null : (
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset>
                <legend className={label}>{t("language")}</legend>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-paper p-1">
                  {LANGUAGES.map((lang) => (
                    <label
                      key={lang}
                      className={cx(
                        "flex h-8 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                        language === lang
                          ? "bg-ink text-paper"
                          : "text-ink-soft hover:text-ink",
                      )}
                    >
                      <input
                        type="radio"
                        name="language"
                        value={lang}
                        checked={language === lang}
                        onChange={() => setLanguage(lang)}
                        disabled={pending}
                        className="sr-only"
                      />
                      {t(`languages.${lang}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="studio-start-level" className={label}>
                  {t("level")}
                </label>
                <select
                  id="studio-start-level"
                  name="level"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  disabled={pending}
                  className={cx(input, "h-10")}
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {t(`levels.${l}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {reopening ? (
            <>
              <input type="hidden" name="language" value={language} />
              <input type="hidden" name="level" value={level} />
            </>
          ) : null}

          {state.error ? (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              {t(`errors.${state.error}`)}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
              {t("next")}
            </p>
            <button
              type="submit"
              disabled={pending || !ready}
              className="shadow-soft inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRight
                  className="h-4 w-4 rtl:rotate-180"
                  aria-hidden="true"
                />
              )}
              {pending
                ? t("submitting")
                : reopening
                  ? t("reopen")
                  : t("submit")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
