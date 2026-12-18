"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  FileText,
  Hourglass,
  Loader2,
  MessageSquare,
  MessagesSquare,
  Plus,
  SendHorizontal,
  Sparkles,
} from "lucide-react";
import { cx, formatDate } from "@/components/courses/ui";
import { AnswerText } from "@/components/learning/answer-text";
import { Button } from "@/components/ui/button";
import { EmptyCard, InlineError } from "@/components/ui/states";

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
  // Read out once per question: "reading" while busy, "ready" when it lands.
  const [announcement, setAnnouncement] = useState("");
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
    setAnnouncement(t("assistant.thinking"));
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
    let answered = false;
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
            answered = true;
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
    // A kept partial answer counts as ready; with nothing to read, the alert speaks.
    setAnnouncement(failed && !answered ? "" : t("assistant.answerReady"));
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
        "mx-auto grid w-full max-w-7xl flex-1 items-start gap-8 p-4 sm:p-8",
        !preview && "lg:grid-cols-[18rem_minmax(0,1fr)]",
      )}
    >
      {/* Conversations (students only: the owner preview keeps nothing) */}
      {preview ? null : (
        <aside className="min-w-0 space-y-5">
          <Button kind="gold" href={base} className="w-full">
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t("assistant.newChat")}
          </Button>
          <section aria-labelledby="assistant-history">
            <h2
              id="assistant-history"
              className="flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-muted"
            >
              <MessagesSquare className="h-4 w-4" aria-hidden="true" />
              {t("assistant.history")}
            </h2>
            {sessions.length === 0 ? (
              <p className="mt-1 text-sm text-ink-muted">
                {t("assistant.noHistory")}
              </p>
            ) : (
              <ul className="mt-1 max-h-72 space-y-1 overflow-y-auto lg:max-h-none">
                {sessions.map((s) => {
                  const current = s.id === sessionId;
                  return (
                    <li key={s.id}>
                      <Link
                        href={`${base}?s=${s.id}`}
                        aria-current={current ? "page" : undefined}
                        className={cx(
                          "focus-inset flex min-h-11 items-start gap-3 rounded-2xl px-4 py-3 transition-colors",
                          current ? "bg-warm-50" : "hover:bg-paper-sunken",
                        )}
                      >
                        <MessageSquare
                          className={cx(
                            "mt-0.5 h-4 w-4 shrink-0",
                            current ? "text-gold-text" : "text-ink-muted",
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            dir="auto"
                            className={cx(
                              "block truncate text-base text-ink",
                              current ? "font-bold" : "font-semibold",
                            )}
                          >
                            {s.title || t("assistant.untitled")}
                          </span>
                          <span className="block text-sm text-ink-muted">
                            {formatDate(s.updatedAt, locale)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* What the assistant reads, and the daily limit (67:2). */}
          <div className="space-y-2 rounded-2xl bg-paper-sunken p-5">
            <FileText className="h-5 w-5 text-ink-soft" aria-hidden="true" />
            {/* The empty chat already says this in its intro. */}
            {ready && messages.length === 0 ? null : (
              <p className="text-sm text-ink-soft">
                {t("assistant.emptyBody", { course: courseTitle })}
              </p>
            )}
            {state.dailyCap ? (
              <p className="text-sm font-semibold text-ink">
                {t("assistant.dailyCap", { count: state.dailyCap })}
              </p>
            ) : null}
          </div>
        </aside>
      )}

      {/* Conversation */}
      <section
        className="flex min-h-[60vh] min-w-0 flex-col rounded-3xl border border-border bg-paper-raised"
        aria-label={t("assistant.title")}
      >
        <div className="flex-1 px-5 py-6 sm:px-8">
          {preview ? (
            <p className="mb-6 rounded-2xl border border-warm bg-warm-50 px-5 py-4 text-base text-ink">
              {t("assistant.previewNote")}
            </p>
          ) : null}
          {!ready ? (
            <NotReady state={state} />
          ) : messages.length === 0 ? (
            <div className="py-4 sm:py-8">
              <h2 className="font-display text-3xl leading-tight text-ink">
                {t("assistant.emptyTitle")}
              </h2>
              <p className="mt-2 max-w-prose text-base text-ink-soft">
                {t("assistant.emptyBody", { course: courseTitle })}
              </p>
              <ul className="mt-6 space-y-2">
                {starters.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => send(s)}
                      disabled={disabled}
                      className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-border-strong bg-paper px-4 py-3 text-start text-base font-semibold text-ink transition-colors hover:bg-paper-sunken disabled:opacity-50"
                    >
                      <Sparkles
                        className="h-5 w-5 shrink-0 text-warm"
                        aria-hidden="true"
                      />
                      <span dir="auto">{s}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            // The conversation as a log; the status line below announces answers.
            <ol
              role="log"
              aria-label={t("assistant.title")}
              className="space-y-8"
            >
              {messages.map((m) =>
                m.role === "user" ? (
                  <li key={m.id} className="flex justify-end">
                    <p
                      dir="auto"
                      className="max-w-[85%] rounded-2xl rounded-ee-lg bg-ink px-4 py-2.5 text-base font-semibold whitespace-pre-line text-paper"
                    >
                      {m.content}
                    </p>
                  </li>
                ) : (
                  <li key={m.id} className="flex items-start gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-green text-warm"
                      aria-hidden="true"
                    >
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <AssistantMessage message={m} courseId={courseId} />
                    </div>
                  </li>
                ),
              )}
            </ol>
          )}

          {error ? (
            <InlineError className="mt-6">
              {t(`assistant.errors.${error}`)}
            </InlineError>
          ) : null}
          <p role="status" className="sr-only">
            {announcement}
          </p>
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(question);
          }}
          className="sticky bottom-0 rounded-b-3xl border-t border-border bg-paper-raised px-4 py-4 sm:px-8"
        >
          <label htmlFor="assistant-question" className="sr-only">
            {t("assistant.inputLabel")}
          </label>
          <div className="flex items-end gap-2 rounded-3xl border-2 border-border-strong bg-paper p-1.5 ps-4 focus-within:border-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--focus-color)]">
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
              // The pill around it draws the focus ring (focus-within); inline
              // so it beats the unlayered global :focus-visible rule.
              style={{ outline: "none" }}
              className="[field-sizing:content] max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base text-ink outline-none placeholder:text-ink-muted disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={disabled || question.trim().length < 2}
              aria-label={t("assistant.send")}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-transparent bg-warm text-warm-foreground transition-[filter] hover:brightness-95 disabled:opacity-40"
            >
              {busy ? (
                <Loader2
                  className="h-5 w-5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <SendHorizontal
                  className="h-5 w-5 rtl:-scale-x-100"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-ink-muted">
            {remaining !== null ? (
              <p>
                {remaining > 0
                  ? t("assistant.remaining", { count: remaining })
                  : t("assistant.capReached")}
              </p>
            ) : (
              <span />
            )}
            <p>{t("assistant.checkAnswers")}</p>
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
    <EmptyCard
      as="h2"
      icon={Hourglass}
      title={t(`assistant.notReady.${key}.title`)}
      body={t(`assistant.notReady.${key}.body`)}
    />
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
        <p className="inline-flex min-h-9 items-center gap-2 text-base text-ink-muted">
          <Loader2
            className="h-5 w-5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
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
          <p className="text-sm font-semibold text-ink-muted">
            {t("assistant.sources")}
          </p>
          <ol className="mt-2 flex flex-wrap gap-2">
            {message.citations.map((c) => {
              const page = pageLabel(t, c);
              const href = `/dashboard/learning/${courseId}?m=${c.materialId}${c.pageStart ? `&p=${c.pageStart}` : ""}`;
              return (
                <li key={c.index}>
                  <Link
                    id={`${listId}-${c.index}`}
                    href={href}
                    className={cx(
                      "inline-flex min-h-9 max-w-[20rem] items-center gap-2 rounded-full border py-1 ps-1 pe-3 text-sm transition-colors",
                      highlight === c.index
                        ? "border-ink bg-warm-50 text-ink"
                        : "border-border-strong bg-paper text-ink-soft hover:bg-paper-sunken hover:text-ink",
                    )}
                  >
                    <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-warm px-1 font-bold text-warm-foreground tabular-nums">
                      {c.index}
                    </span>
                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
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
