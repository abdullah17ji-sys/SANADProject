"use client";

// TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
// Delete this folder with the rest of the demo once the real Phase 2 chatbot exists.

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  ChevronDown,
  FileText,
  Info,
  Loader2,
  SendHorizontal,
  Timer,
} from "lucide-react";
import { askDemoAction } from "@/app/dashboard/rag-demo/actions";
import { btnPrimary, card, cx } from "@/components/courses/ui";

const KNOWN_ERRORS = [
  "invalid",
  "forbidden",
  "not_found",
  "archived",
  "unauthenticated",
  "model_unavailable",
  "model_timeout",
  "not_configured",
  "empty_answer",
];

export function RagDemoView({ courses }) {
  const t = useTranslations("RagDemo");
  const [course, setCourse] = useState(null);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col p-4 sm:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {t("title")}
        </h1>
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
          {t("badge")}
        </span>
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4">
        <Info
          className="mt-0.5 h-5 w-5 shrink-0 text-warning"
          aria-hidden="true"
        />
        <div>
          <p className="text-sm font-semibold text-ink">{t("noticeTitle")}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {t("notice")}
          </p>
        </div>
      </div>

      {course ? (
        // key: a new course starts a fresh conversation.
        <Chat
          key={course.id}
          t={t}
          course={course}
          onBack={() => setCourse(null)}
        />
      ) : (
        <CoursePicker t={t} courses={courses} onPick={setCourse} />
      )}
    </div>
  );
}

function CoursePicker({ t, courses, onPick }) {
  if (courses.length === 0)
    return (
      <div className={cx(card, "mt-6 text-center")}>
        <p className="text-sm text-ink-soft">{t("noCourses")}</p>
        <Link
          href="/dashboard/courses"
          className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
        >
          {t("goToCourses")}
        </Link>
      </div>
    );

  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold text-ink">{t("pickCourse")}</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {courses.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onPick(c)}
              disabled={c.ready === 0}
              className={cx(
                card,
                "flex w-full items-start gap-3 !p-4 text-start transition-colors",
                c.ready > 0
                  ? "hover:border-primary/50 hover:bg-primary-soft/40"
                  : "cursor-not-allowed opacity-60",
              )}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span
                  dir="auto"
                  className="block truncate text-[15px] font-semibold text-ink"
                >
                  {c.title}
                </span>
                <span className="mt-0.5 block text-[13px] text-ink-soft">
                  {t("readyCount", { ready: c.ready })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Chat({ t, course, onBack }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [pending, startTransition] = useTransition();
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  function send() {
    const text = question.trim();
    if (text.length < 2 || pending) return;
    setQuestion("");
    setMessages((m) => [...m, { role: "user", text }]);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("courseId", course.id);
      fd.set("question", text);
      let result;
      try {
        result = await askDemoAction(null, fd);
      } catch {
        result = { error: "unknown" };
      }
      setMessages((m) => [...m, { role: "assistant", result }]);
    });
  }

  return (
    <section className={cx(card, "mt-6 flex flex-col !p-0")}>
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={onBack}
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-ink-soft hover:bg-paper-sunken disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("changeCourse")}
        </button>
        <span
          dir="auto"
          className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink"
        >
          {course.title}
        </span>
        <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-ink-soft">
          {t("studentView")}
        </span>
      </header>

      <div
        aria-live="polite"
        className="flex min-h-[320px] flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-5"
        style={{ maxHeight: "60vh" }}
      >
        {messages.length === 0 && !pending ? (
          <div className="m-auto max-w-md text-center">
            <Bot className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              {t("emptyChat")}
            </p>
          </div>
        ) : null}

        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <p
                dir="auto"
                className="max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-line text-primary-foreground"
              >
                {m.text}
              </p>
            </div>
          ) : (
            <AssistantMessage key={i} t={t} id={i} result={m.result} />
          ),
        )}

        {pending ? (
          <div className="flex items-center gap-2 text-sm text-ink-soft">
            <Loader2
              className="h-4 w-4 animate-spin text-primary"
              aria-hidden="true"
            />
            {t("thinking")}
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="border-t border-border p-3 sm:p-4"
      >
        <div className="flex items-end gap-2">
          <textarea
            dir="auto"
            rows={2}
            maxLength={1000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={t("placeholder")}
            aria-label={t("placeholder")}
            className="min-h-[44px] flex-1 resize-none rounded-xl border border-border bg-paper px-3 py-2.5 text-[15px] leading-relaxed text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <button
            type="submit"
            disabled={pending || question.trim().length < 2}
            className={cx(btnPrimary, "h-11 shrink-0")}
          >
            <SendHorizontal
              className="h-4 w-4 rtl:rotate-180"
              aria-hidden="true"
            />
            <span className="sr-only sm:not-sr-only">{t("send")}</span>
          </button>
        </div>
        <p className="mt-2 text-[12px] text-ink-faint">{t("inputHint")}</p>
      </form>
    </section>
  );
}

function AssistantMessage({ t, id, result }) {
  const chunks = result.chunks ?? [];
  const cited = new Set(result.cited ?? []);
  const anchor = (n) => `m${id}-chunk-${n}`;

  return (
    <div className="flex items-start gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Bot className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="max-w-[90%] min-w-0 flex-1 space-y-2">
        {result.error ? (
          <p
            role="alert"
            className="rounded-2xl rounded-ss-md border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger"
          >
            {t(
              `errors.${KNOWN_ERRORS.includes(result.error) ? result.error : "unknown"}`,
            )}
          </p>
        ) : (
          <p
            dir="auto"
            className="rounded-2xl rounded-ss-md bg-paper-sunken px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-line text-ink"
          >
            <WithCitations
              text={result.answer ?? ""}
              count={chunks.length}
              anchor={anchor}
            />
          </p>
        )}

        {result.retrievalMs != null ? (
          <div className="flex flex-wrap gap-1.5 text-[12px] text-ink-faint">
            <Timing label={t("retrievalMs", { ms: result.retrievalMs })} />
            {result.answerMs != null ? (
              <Timing label={t("answerMs", { ms: result.answerMs })} />
            ) : null}
          </div>
        ) : null}

        {result.retrievalMs != null ? (
          <details className="group rounded-xl border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-ink-soft">
              <ChevronDown
                className="h-4 w-4 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
              {t("sources", { count: chunks.length })}
            </summary>
            <ol className="space-y-2 border-t border-border p-2">
              {chunks.map((c) => (
                <li
                  key={c.index}
                  id={anchor(c.index)}
                  className={cx(
                    "scroll-mt-24 rounded-lg border border-border bg-paper p-3",
                    cited.has(c.index) &&
                      "border-primary/50 ring-1 ring-primary/30",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-soft">
                    <span className="font-semibold text-primary">
                      [{c.index}]
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-ink">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span dir="auto">{c.materialTitle}</span>
                    </span>
                    <span>{pages(t, c)}</span>
                    <span dir="ltr" className="tabular-nums">
                      {t("score", { score: c.score.toFixed(4) })}
                    </span>
                    {cited.has(c.index) ? (
                      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] text-primary">
                        {t("cited")}
                      </span>
                    ) : null}
                  </div>
                  {c.headingPath.length ? (
                    <p dir="auto" className="mt-1 text-[12px] text-ink-faint">
                      {c.headingPath.join(" › ")}
                    </p>
                  ) : null}
                  <p
                    dir="auto"
                    className="mt-1.5 line-clamp-4 text-[13px] leading-relaxed whitespace-pre-line text-ink-soft"
                  >
                    {c.content}
                  </p>
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>
    </div>
  );
}

function Timing({ label: text }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 tabular-nums">
      <Timer className="h-3 w-3" aria-hidden="true" />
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

/** Turns "[2]" into a link to source 2 of this message (only for numbers that exist). */
function WithCitations({ text, count, anchor }) {
  return text.split(/(\[\d+\])/g).map((part, i) => {
    const n = Number(part.match(/^\[(\d+)\]$/)?.[1]);
    if (n >= 1 && n <= count)
      return (
        <a
          key={i}
          href={`#${anchor(n)}`}
          onClick={(e) => {
            // Open the sources list first so the jump lands on a visible card.
            const target = document.getElementById(anchor(n));
            const details = target?.closest("details");
            if (details) details.open = true;
            if (target) {
              e.preventDefault();
              target.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          }}
          className="mx-0.5 rounded bg-primary-soft px-1 text-[13px] font-semibold text-primary hover:underline"
        >
          {part}
        </a>
      );
    return part;
  });
}
