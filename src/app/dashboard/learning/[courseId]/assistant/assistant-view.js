"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowUp,
  FileText,
  Hourglass,
  Loader2,
  MessageSquarePlus,
  MessagesSquare,
} from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";
import { AnswerText } from "@/components/learning/answer-text";

const KNOWN_ERRORS = new Set([
  "not_ready",
  "daily_cap",
  "archived",
  "forbidden",
  "not_found",
  "model_timeout",
  "model_unavailable",
  "empty_answer",
  "invalid",
]);

function pageLabel(t, c) {
  if (c.pageStart == null) return null;
  return c.pageEnd && c.pageEnd !== c.pageStart
    ? t("assistant.pages", { from: c.pageStart, to: c.pageEnd })
    : t("assistant.page", { page: c.pageStart });
}

/** Reads an NDJSON response body, calling onEvent for every line. */
async function readEvents(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line));
    }
  }
}

export function AssistantView({ courseId, courseTitle, materials, state }) {
  const t = useTranslations("StudentAI");
  const locale = useLocale();
  const base = `/dashboard/learning/${courseId}/assistant`;

  const [sessions, setSessions] = useState(state.sessions);
  const [sessionId, setSessionId] = useState(state.session?.id ?? null);
  const [messages, setMessages] = useState(state.session?.messages ?? []);
  const [remaining, setRemaining] = useState(state.remaining);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  const preview = state.preview;
  const ready = state.ready > 0 && !state.archived;
  // remaining is null in the owner preview: no daily cap.
  const capped = remaining !== null && remaining <= 0;
  const disabled = !ready || busy || capped;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages]);

  function updateLast(patch) {
    setMessages((list) => {
      const next = [...list];
      const last = next[next.length - 1];
      next[next.length - 1] = { ...last, ...patch(last) };
      return next;
    });
  }

  async function send(text) {
    const q = text.trim();
    if (q.length < 2 || disabled) return;
    setError(null);
    setBusy(true);
    setQuestion("");
    setMessages((list) => [
      ...list,
      { id: `u-${Date.now()}`, role: "user", content: q, citations: [] },
      {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: "",
        citations: [],
        streaming: true,
      },
    ]);

    let failed = null;
    try {
      const response = await fetch(`/api/courses/${courseId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          sessionId,
          locale,
          ...(preview && {
            previewHistory: messages
              .filter((m) => m.content && !m.streaming)
              .slice(-8)
              .map((m) => ({
                role: m.role,
                content: m.content.slice(0, 4000),
              })),
          }),
        }),
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        failed = body.error ?? "unknown";
      } else {
        await readEvents(response.body, (event) => {
          if (event.type === "session") {
            if (!sessionId) {
              setSessionId(event.sessionId);
              setSessions((list) => [
                {
                  id: event.sessionId,
                  title: event.title,
                  updatedAt: new Date().toISOString(),
                },
                ...list.filter((s) => s.id !== event.sessionId),
              ]);
              window.history.replaceState(
                null,
                "",
                `${base}?s=${event.sessionId}`,
              );
            }
          } else if (event.type === "delta") {
            updateLast((last) => ({ content: last.content + event.text }));
          } else if (event.type === "done") {
            updateLast(() => ({
              id: event.messageId ?? `a-${Date.now()}`,
              citations: event.citations ?? [],
              streaming: false,
            }));
            setRemaining((n) => (n === null ? null : Math.max(0, n - 1)));
          } else if (event.type === "error") {
            failed = event.code;
          }
        });
      }
    } catch {
      failed = "network";
    }

    if (failed) {
      // Drop the empty answer; keep a partial one so nothing the student read disappears.
      setMessages((list) => {
        const last = list[list.length - 1];
        if (last?.role === "assistant" && !last.content)
          return list.slice(0, -1);
        return list.map((m, i) =>
          i === list.length - 1 ? { ...m, streaming: false } : m,
        );
      });
      if (failed === "daily_cap") setRemaining(0);
      setError(KNOWN_ERRORS.has(failed) ? failed : "unknown");
    }
    setBusy(false);
    inputRef.current?.focus();
  }

  const starters = [
    materials[0] &&
      t("assistant.starters.summarize", { title: materials[0].title }),
    (materials[1] ?? materials[0]) &&
      t("assistant.starters.mainIdeas", {
        title: (materials[1] ?? materials[0]).title,
      }),
    t("assistant.starters.quizFocus"),
  ].filter(Boolean);

  return (
    <div
      className={cx(
        "mx-auto grid w-full max-w-7xl flex-1",
        !preview && "lg:grid-cols-[16rem_minmax(0,1fr)]",
      )}
    >
      {/* Conversations (students only: the owner preview keeps nothing) */}
      <aside
        className={cx(
          "border-b border-border p-4 lg:border-e lg:border-b-0",
          preview && "hidden",
        )}
      >
        <Link
          href={base}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-paper-raised text-sm font-semibold text-ink transition-colors hover:bg-paper-sunken"
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          {t("assistant.newChat")}
        </Link>
        <details className="group mt-4" open>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-ink-muted lg:pointer-events-none">
            <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {t("assistant.history")}
          </summary>
          {sessions.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-faint">
              {t("assistant.noHistory")}
            </p>
          ) : (
            <ul className="mt-2 max-h-72 space-y-0.5 overflow-y-auto lg:max-h-none">
              {sessions.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`${base}?s=${s.id}`}
                    aria-current={s.id === sessionId ? "page" : undefined}
                    className={cx(
                      "block rounded-lg px-2.5 py-2 transition-colors",
                      s.id === sessionId
                        ? "bg-primary/10"
                        : "hover:bg-paper-sunken",
                    )}
                  >
                    <span
                      className={cx(
                        "block truncate text-[13px] font-medium",
                        s.id === sessionId ? "text-primary" : "text-ink",
                      )}
                    >
                      {s.title || t("assistant.untitled")}
                    </span>
                    <span className="block text-[11px] text-ink-muted">
                      {formatDate(s.updatedAt, locale)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </details>
      </aside>

      {/* Conversation */}
      <section
        className="flex min-h-[60vh] min-w-0 flex-col"
        aria-label={t("assistant.title")}
      >
        <div className="flex-1 px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-[44rem]">
            {preview ? (
              <p className="mb-6 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3 text-[13px] leading-relaxed text-warm-900">
                {t("assistant.previewNote")}
              </p>
            ) : null}
            {!ready ? (
              <NotReady state={state} />
            ) : messages.length === 0 ? (
              <div className="pt-6 sm:pt-12">
                <h2 className="font-display text-3xl leading-tight text-ink">
                  {t("assistant.emptyTitle")}
                </h2>
                <p className="mt-2 max-w-prose text-[15px] leading-relaxed text-ink-soft">
                  {t("assistant.emptyBody", { course: courseTitle })}
                </p>
                <ul className="mt-6 space-y-2">
                  {starters.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => send(s)}
                        disabled={disabled}
                        className="w-full rounded-xl border border-border bg-paper-raised px-4 py-3 text-start text-sm text-ink transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <ol className="space-y-8">
                {messages.map((m) =>
                  m.role === "user" ? (
                    <li key={m.id} className="flex justify-end">
                      <p
                        dir="auto"
                        className="max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-line text-primary-foreground"
                      >
                        {m.content}
                      </p>
                    </li>
                  ) : (
                    <li key={m.id}>
                      <AssistantMessage message={m} courseId={courseId} />
                    </li>
                  ),
                )}
              </ol>
            )}

            {error ? (
              <p
                role="alert"
                className="mt-6 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
              >
                {t(`assistant.errors.${error}`)}
              </p>
            ) : null}
            <div ref={endRef} />
          </div>
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(question);
          }}
          className="sticky bottom-0 border-t border-border bg-paper/95 px-4 py-3 backdrop-blur sm:px-8"
        >
          <div className="mx-auto max-w-[44rem]">
            <label htmlFor="assistant-question" className="sr-only">
              {t("assistant.inputLabel")}
            </label>
            <div className="flex items-end gap-2 rounded-2xl border border-border bg-paper-raised p-2 focus-within:border-primary/50">
              <textarea
                id="assistant-question"
                ref={inputRef}
                rows={1}
                value={question}
                maxLength={2000}
                disabled={!ready || capped}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    send(question);
                  }
                }}
                placeholder={t("assistant.placeholder")}
                className="[field-sizing:content] max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] text-ink outline-none placeholder:text-ink-faint disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={disabled || question.trim().length < 2}
                aria-label={t("assistant.send")}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {remaining !== null ? (
              <p className="mt-1.5 text-[12px] text-ink-muted">
                {remaining > 0
                  ? t("assistant.remaining", { count: remaining })
                  : t("assistant.capReached")}
              </p>
            ) : null}
          </div>
        </form>
      </section>
    </div>
  );
}

function NotReady({ state }) {
  const t = useTranslations("StudentAI");
  const key = state.archived
    ? "archived"
    : state.total === 0
      ? "noMaterial"
      : "preparing";
  return (
    <div className="mt-8 rounded-2xl border border-dashed border-border px-6 py-10 text-center">
      <Hourglass
        className="mx-auto h-6 w-6 text-ink-faint"
        aria-hidden="true"
      />
      <p className="mt-3 text-base font-semibold text-ink">
        {t(`assistant.notReady.${key}.title`)}
      </p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">
        {t(`assistant.notReady.${key}.body`)}
      </p>
    </div>
  );
}

function AssistantMessage({ message, courseId }) {
  const t = useTranslations("StudentAI");
  const [highlight, setHighlight] = useState(null);
  const listId = `sources-${message.id}`;

  function onCite(n) {
    setHighlight(n);
    document.getElementById(`${listId}-${n}`)?.focus();
  }

  return (
    <article>
      {message.streaming && !message.content ? (
        <p className="inline-flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t("assistant.thinking")}
        </p>
      ) : (
        <AnswerText
          text={message.content}
          citations={message.citations}
          onCite={onCite}
          citeLabel={(n) => t("assistant.sourceN", { n })}
        />
      )}

      {message.citations.length > 0 ? (
        <div className="mt-4">
          <p className="text-[12px] font-medium text-ink-muted">
            {t("assistant.sources")}
          </p>
          <ol className="mt-1.5 flex flex-wrap gap-2">
            {message.citations.map((c) => {
              const page = pageLabel(t, c);
              const href = `/dashboard/learning/${courseId}?m=${c.materialId}${c.pageStart ? `&p=${c.pageStart}` : ""}`;
              return (
                <li key={c.index}>
                  <Link
                    id={`${listId}-${c.index}`}
                    href={href}
                    className={cx(
                      "inline-flex max-w-[18rem] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors",
                      highlight === c.index
                        ? "border-primary/50 bg-primary/10 text-primary"
                        : "border-border bg-paper-raised text-ink-soft hover:border-primary/40 hover:text-ink",
                    )}
                  >
                    <span className="font-semibold tabular-nums">
                      {c.index}
                    </span>
                    <FileText
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span dir="auto" className="truncate">
                      {c.materialTitle}
                    </span>
                    {page ? (
                      <span className="shrink-0 text-ink-muted">{page}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </article>
  );
}
