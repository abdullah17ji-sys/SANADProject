"use client";

// TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
// Delete this folder with the rest of the demo once the real Phase 2 chatbot exists.

import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Sparkles, FileText, Timer, Loader2 } from "lucide-react";
import { askDemoAction } from "@/app/dashboard/rag-demo/actions";
import { btnPrimary, card, cx, input, label } from "@/components/courses/ui";

const KNOWN_ERRORS = [
  "invalid",
  "forbidden",
  "not_found",
  "archived",
  "unauthenticated",
  "model_unavailable",
  "not_configured",
  "empty_answer",
];

export function RagDemoView({ courses }) {
  const t = useTranslations("RagDemo");
  const [state, formAction, pending] = useActionState(askDemoAction, {});
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [question, setQuestion] = useState("");

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {t("title")}
        </h1>
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
          {t("badge")}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{t("subtitle")}</p>

      {courses.length === 0 ? (
        <div className={cx(card, "mt-6 text-center")}>
          <p className="text-sm text-ink-soft">{t("noCourses")}</p>
          <Link
            href="/dashboard/courses"
            className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
          >
            {t("goToCourses")}
          </Link>
        </div>
      ) : (
        <form action={formAction} className={cx(card, "mt-6 space-y-4")}>
          <div>
            <label htmlFor="courseId" className={label}>
              {t("course")}
            </label>
            <select
              id="courseId"
              name="courseId"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              disabled={pending}
              className={cx(input, "h-11")}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {t("courseOption", { title: c.title, ready: c.ready })}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="question" className={label}>
              {t("question")}
            </label>
            <textarea
              id="question"
              name="question"
              dir="auto"
              rows={3}
              required
              minLength={2}
              maxLength={1000}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t("questionPlaceholder")}
              disabled={pending}
              className={cx(input, "resize-y py-2.5 leading-relaxed")}
            />
          </div>
          <button type="submit" disabled={pending} className={btnPrimary}>
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {pending ? t("asking") : t("ask")}
          </button>
        </form>
      )}

      <div aria-live="polite">
        {state.error ? (
          <p
            role="alert"
            className="mt-6 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {t(`errors.${KNOWN_ERRORS.includes(state.error) ? state.error : "unknown"}`)}
          </p>
        ) : null}

        {state.chunks ? <Results t={t} state={state} /> : null}
      </div>
    </div>
  );
}

function Results({ t, state }) {
  const cited = new Set(state.cited ?? []);
  return (
    <div className="mt-6 space-y-6">
      <div className="flex flex-wrap gap-2 text-[13px] text-ink-soft">
        <Timing label={t("retrievalMs", { ms: state.retrievalMs })} />
        {state.answerMs != null ? (
          <Timing label={t("answerMs", { ms: state.answerMs })} />
        ) : null}
        {state.model ? (
          <span className="rounded-full border border-border px-3 py-1" dir="ltr">
            {state.model}
          </span>
        ) : null}
      </div>

      {state.answer ? (
        <section className={card}>
          <h2 className="text-sm font-semibold text-ink">{t("answer")}</h2>
          <p
            dir="auto"
            className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-ink"
          >
            <WithCitations text={state.answer} count={state.chunks.length} />
          </p>
        </section>
      ) : null}

      <section>
        <h2 className="text-sm font-semibold text-ink">
          {t("chunks", { count: state.chunks.length })}
        </h2>
        {state.chunks.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">{t("noChunks")}</p>
        ) : (
          <ol className="mt-3 space-y-3">
            {state.chunks.map((c) => (
              <li
                key={c.index}
                id={`chunk-${c.index}`}
                className={cx(
                  card,
                  "scroll-mt-24 !p-4",
                  cited.has(c.index) && "border-primary/50 ring-1 ring-primary/30",
                )}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-soft">
                  <span className="font-semibold text-primary">[{c.index}]</span>
                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span dir="auto">{c.materialTitle}</span>
                  </span>
                  <span>{pages(t, c)}</span>
                  <span dir="ltr" className="tabular-nums">
                    {t("score", { score: c.score.toFixed(4) })}
                  </span>
                  {cited.has(c.index) ? (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary">
                      {t("cited")}
                    </span>
                  ) : null}
                </div>
                {c.headingPath.length ? (
                  <p dir="auto" className="mt-1 text-[13px] text-ink-faint">
                    {c.headingPath.join(" › ")}
                  </p>
                ) : null}
                <details className="mt-2">
                  <summary
                    dir="auto"
                    className="cursor-pointer text-sm leading-relaxed text-ink-soft"
                  >
                    {c.content.slice(0, 220)}
                    {c.content.length > 220 ? "…" : ""}
                  </summary>
                  <p
                    dir="auto"
                    className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink"
                  >
                    {c.content}
                  </p>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function Timing({ label: text }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 tabular-nums">
      <Timer className="h-3.5 w-3.5" aria-hidden="true" />
      {text}
    </span>
  );
}

function pages(t, c) {
  if (c.pageStart == null) return "";
  return c.pageEnd != null && c.pageEnd !== c.pageStart
    ? t("pages", { from: c.pageStart, to: c.pageEnd })
    : t("page", { page: c.pageStart });
}

/** Turns "[2]" into a link to chunk card 2 (only for numbers that exist). */
function WithCitations({ text, count }) {
  return text.split(/(\[\d+\])/g).map((part, i) => {
    const n = Number(part.match(/^\[(\d+)\]$/)?.[1]);
    if (n >= 1 && n <= count)
      return (
        <a
          key={i}
          href={`#chunk-${n}`}
          className="mx-0.5 rounded bg-primary-soft px-1 text-[13px] font-semibold text-primary hover:underline"
        >
          {part}
        </a>
      );
    return part;
  });
}
