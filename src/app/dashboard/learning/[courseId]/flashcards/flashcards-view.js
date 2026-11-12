"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Check,
  GalleryVerticalEnd,
  Loader2,
  RotateCcw,
  Shuffle,
  Undo2,
} from "lucide-react";
import { btnPrimary, btnSecondary, cx } from "@/components/courses/ui";
import {
  markFlashcardAction,
  prepareFlashcardsAction,
  restartFlashcardsAction,
} from "./actions";

const POLL_MS = 6000;
const MAX_POLLS = 40; // about 4 minutes

/** Ruled index-card paper: a warm header rule, then faint blue-green lines. */
const ruled = {
  backgroundImage:
    "linear-gradient(to bottom, transparent 3.25rem, hsl(var(--warm-400) / 0.55) 3.25rem, hsl(var(--warm-400) / 0.55) calc(3.25rem + 2px), transparent calc(3.25rem + 2px)), repeating-linear-gradient(to bottom, transparent 0, transparent 1.95rem, hsl(var(--primary) / 0.07) 1.95rem, hsl(var(--primary) / 0.07) 2rem)",
  backgroundPosition: "0 0, 0 3.4rem",
};

export function FlashcardsView({ courseId, deck }) {
  const t = useTranslations("StudentAI");
  const router = useRouter();

  // Marks changed in this visit, on top of the saved ones: shown at once, saved in the
  // background (never saved in the owner preview). Cards that arrive while polling just
  // use their saved status.
  const [overrides, setOverrides] = useState({});
  const marks = useMemo(
    () =>
      Object.fromEntries(
        deck.cards.map((c) => [
          c.id,
          c.id in overrides ? overrides[c.id] : c.status,
        ]),
      ),
    [deck.cards, overrides],
  );
  const [materialId, setMaterialId] = useState("all");
  const [onlyReview, setOnlyReview] = useState(false);
  const [queue, setQueue] = useState(null); // card ids of the running session
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [restarting, startRestart] = useTransition();

  // Background generation: kick it off, then poll until every material has cards.
  const hasPending = deck.materials.some((m) => m.state === "pending");
  const preparing = deck.preparing > 0 && !deck.archived;
  const [polls, setPolls] = useState(0);
  useEffect(() => {
    if (hasPending && !deck.archived) prepareFlashcardsAction(courseId);
  }, [hasPending, deck.archived, courseId]);
  useEffect(() => {
    if (!preparing || polls >= MAX_POLLS) return undefined;
    const id = setTimeout(() => {
      setPolls((n) => n + 1);
      router.refresh();
    }, POLL_MS);
    return () => clearTimeout(id);
  }, [preparing, polls, router]);

  const cardsById = useMemo(
    () => new Map(deck.cards.map((c) => [c.id, c])),
    [deck.cards],
  );
  const pool = deck.cards.filter(
    (c) =>
      (materialId === "all" || c.materialId === materialId) &&
      (!onlyReview || marks[c.id] === "review"),
  );
  const counts = deck.cards.reduce(
    (acc, c) => {
      acc[marks[c.id] ?? "unseen"]++;
      return acc;
    },
    { known: 0, review: 0, unseen: 0 },
  );

  const start = useCallback((ids) => {
    setQueue(ids);
    setIndex(0);
    setFlipped(false);
  }, []);

  const current = queue ? cardsById.get(queue[index]) : null;
  const finished = queue && index >= queue.length;

  const mark = useCallback(
    (status) => {
      if (!current) return;
      setOverrides((m) => ({ ...m, [current.id]: status }));
      setFlipped(false);
      setIndex((i) => i + 1);
      if (!deck.preview) {
        markFlashcardAction({ courseId, conceptId: current.id, status }).then(
          (r) => setSaveError(Boolean(r?.error)),
        );
      }
    },
    [current, courseId, deck.preview],
  );

  // Keyboard: Space / Enter flips, 1 = review again, 2 = got it, ← back.
  useEffect(() => {
    if (!current) return undefined;
    function onKey(e) {
      if (e.target.closest?.("input, textarea, select, button, a")) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && e.key === "1") mark("review");
      else if (flipped && e.key === "2") mark("known");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, flipped, mark]);

  if (deck.cards.length === 0) {
    return (
      <Shell>
        {deck.preview ? <PreviewNote /> : null}
        <EmptyDeck deck={deck} preparing={preparing} />
      </Shell>
    );
  }

  return (
    <Shell>
      {deck.preview ? <PreviewNote /> : null}
      {preparing ? <PreparingNote count={deck.preparing} /> : null}

      {/* Progress across the whole deck */}
      <section aria-label={t("flashcards.progressLabel")} className="mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-ink-soft">
            {t("flashcards.summary", {
              total: deck.cards.length,
              known: counts.known,
              review: counts.review,
            })}
          </p>
        </div>
        <div
          className="mt-2 flex h-2 overflow-hidden rounded-full bg-paper-sunken"
          aria-hidden="true"
        >
          <span
            className="bg-success"
            style={{ width: `${(counts.known / deck.cards.length) * 100}%` }}
          />
          <span
            className="bg-warm-400"
            style={{ width: `${(counts.review / deck.cards.length) * 100}%` }}
          />
        </div>
      </section>

      {!queue || finished ? (
        <SessionSetup
          deck={deck}
          materialId={materialId}
          setMaterialId={setMaterialId}
          onlyReview={onlyReview}
          setOnlyReview={setOnlyReview}
          pool={pool}
          counts={counts}
          finished={finished}
          sessionLength={queue?.length ?? 0}
          onStart={(shuffle) => {
            const ids = pool.map((c) => c.id);
            if (shuffle) {
              for (let i = ids.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [ids[i], ids[j]] = [ids[j], ids[i]];
              }
            }
            start(ids);
          }}
          onRestart={() =>
            startRestart(async () => {
              if (!deck.preview) await restartFlashcardsAction(courseId);
              setOverrides(
                Object.fromEntries(deck.cards.map((c) => [c.id, null])),
              );
              setOnlyReview(false);
              setQueue(null);
            })
          }
          restarting={restarting}
        />
      ) : (
        <Study
          courseId={courseId}
          card={current}
          position={index + 1}
          total={queue.length}
          remaining={queue.slice(index + 1).length}
          flipped={flipped}
          onFlip={() => setFlipped((f) => !f)}
          onMark={mark}
          onBack={
            index > 0
              ? () => {
                  setIndex((i) => i - 1);
                  setFlipped(false);
                }
              : null
          }
          onStop={() => setQueue(null)}
        />
      )}

      {saveError ? (
        <p role="alert" className="mt-4 text-center text-[13px] text-danger">
          {t("flashcards.saveError")}
        </p>
      ) : null}
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      {children}
    </div>
  );
}

function PreviewNote() {
  const t = useTranslations("StudentAI");
  return (
    <p className="mb-6 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3 text-[13px] leading-relaxed text-warm-900">
      {t("flashcards.previewNote")}
    </p>
  );
}

function PreparingNote({ count }) {
  const t = useTranslations("StudentAI");
  return (
    <p
      role="status"
      className="mb-6 flex items-center gap-2 rounded-xl border border-border bg-paper-raised px-4 py-3 text-[13px] text-ink-soft"
    >
      <Loader2
        className="h-4 w-4 shrink-0 animate-spin text-primary"
        aria-hidden="true"
      />
      {t("flashcards.preparing", { count })}
    </p>
  );
}

function EmptyDeck({ deck, preparing }) {
  const t = useTranslations("StudentAI");
  const key = deck.archived
    ? "archived"
    : preparing
      ? "making"
      : deck.materials.length === 0
        ? deck.waitingForMaterial
          ? "waiting"
          : "noMaterial"
        : "failed";
  return (
    <div className="rounded-2xl border border-dashed border-border px-6 py-14 text-center">
      {preparing ? (
        <Loader2
          className="mx-auto h-6 w-6 animate-spin text-primary"
          aria-hidden="true"
        />
      ) : (
        <GalleryVerticalEnd
          className="mx-auto h-6 w-6 text-ink-faint"
          aria-hidden="true"
        />
      )}
      <p className="mt-3 text-base font-semibold text-ink">
        {t(`flashcards.empty.${key}.title`)}
      </p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">
        {t(`flashcards.empty.${key}.body`)}
      </p>
    </div>
  );
}

function SessionSetup({
  deck,
  materialId,
  setMaterialId,
  onlyReview,
  setOnlyReview,
  pool,
  counts,
  finished,
  sessionLength,
  onStart,
  onRestart,
  restarting,
}) {
  const t = useTranslations("StudentAI");
  const withCards = deck.materials.filter((m) => m.count > 0);

  return (
    <div className="space-y-6">
      {finished ? (
        <div className="rounded-2xl border border-success/30 bg-success/5 px-5 py-5">
          <p className="font-display text-2xl text-ink">
            {t("flashcards.doneTitle")}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {t("flashcards.doneBody", {
              count: sessionLength,
              review: counts.review,
            })}
          </p>
        </div>
      ) : null}

      <fieldset>
        <legend className="mb-2 text-[13px] font-medium text-ink">
          {t("flashcards.chooseMaterial")}
        </legend>
        <div className="flex flex-wrap gap-2">
          {[
            {
              id: "all",
              title: t("flashcards.allMaterials"),
              count: deck.cards.length,
            },
            ...withCards,
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={materialId === m.id}
              onClick={() => setMaterialId(m.id)}
              className={cx(
                "inline-flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors",
                materialId === m.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-paper-raised text-ink-soft hover:border-primary/40 hover:text-ink",
              )}
            >
              <span dir="auto" className="truncate">
                {m.title}
              </span>
              <span className="tabular-nums opacity-70">{m.count}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-ink">
        <input
          type="checkbox"
          checked={onlyReview}
          onChange={(e) => setOnlyReview(e.target.checked)}
          className="h-4 w-4 accent-[hsl(var(--primary))]"
        />
        {t("flashcards.onlyReview", { count: counts.review })}
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!pool.length}
          onClick={() => onStart(false)}
          className={btnPrimary}
        >
          {finished
            ? t("flashcards.studyAgain", { count: pool.length })
            : t("flashcards.study", { count: pool.length })}
        </button>
        <button
          type="button"
          disabled={pool.length < 2}
          onClick={() => onStart(true)}
          className={btnSecondary}
        >
          <Shuffle className="h-4 w-4" aria-hidden="true" />
          {t("flashcards.shuffle")}
        </button>
        {counts.known + counts.review > 0 ? (
          <button
            type="button"
            onClick={onRestart}
            disabled={restarting}
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:opacity-50"
          >
            {restarting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            )}
            {t("flashcards.restart")}
          </button>
        ) : null}
      </div>
      {onlyReview && !pool.length ? (
        <p className="text-[13px] text-ink-muted">
          {t("flashcards.nothingToReview")}
        </p>
      ) : null}

      {deck.materials.some((m) => m.state === "failed") ? (
        <p className="text-[12px] text-ink-muted">
          {t("flashcards.someFailed")}
        </p>
      ) : null}
    </div>
  );
}

function Study({
  courseId,
  card,
  position,
  total,
  remaining,
  flipped,
  onFlip,
  onMark,
  onBack,
  onStop,
}) {
  const t = useTranslations("StudentAI");
  const source = `/dashboard/learning/${courseId}?m=${card.materialId}${card.page ? `&p=${card.page}` : ""}`;
  const behind = Math.min(2, remaining);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-[13px] text-ink-muted">
        <span className="tabular-nums">
          {t("flashcards.position", { n: position, total })}
        </span>
        <button
          type="button"
          onClick={onStop}
          className="rounded-md px-2 py-1 hover:bg-paper-sunken hover:text-ink"
        >
          {t("flashcards.stop")}
        </button>
      </div>

      {/* The stack: the cards still to come sit under the current one. */}
      <div className="relative isolate pb-5">
        {Array.from({ length: behind }, (_, i) => (
          <div
            key={i}
            aria-hidden="true"
            className="shadow-soft absolute inset-x-0 top-0 h-full rounded-2xl border border-border bg-paper-raised"
            style={{
              transform: `translateY(${(i + 1) * 9}px) scale(${1 - (i + 1) * 0.035}) rotate(${i === 0 ? -0.8 : 1}deg)`,
              zIndex: -1 - i,
              opacity: 1 - i * 0.25,
            }}
          />
        ))}

        <div className="[perspective:1600px]">
          <button
            type="button"
            onClick={onFlip}
            aria-label={
              flipped
                ? t("flashcards.showQuestion")
                : t("flashcards.showAnswer")
            }
            className="relative block h-[22rem] w-full rounded-2xl text-start outline-offset-4 transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none sm:h-[20rem]"
            style={{ transform: flipped ? "rotateY(180deg)" : "none" }}
          >
            <CardFace style={ruled} hidden={flipped}>
              <CardHeader card={card} label={t("flashcards.question")} />
              <p
                dir="auto"
                className="mt-8 font-display text-[1.65rem] leading-snug text-ink sm:text-3xl"
              >
                {card.question}
              </p>
              <p className="absolute inset-x-6 bottom-5 text-center text-[12px] text-ink-faint">
                {t("flashcards.tapToFlip")}
              </p>
            </CardFace>
            <CardFace style={ruled} back hidden={!flipped}>
              <CardHeader card={card} label={t("flashcards.answer")} />
              <p
                dir="auto"
                className="mt-6 font-display text-3xl leading-tight text-primary"
              >
                {card.term}
              </p>
              <p
                dir="auto"
                className="mt-3 text-[15px] leading-8 text-ink-soft"
              >
                {card.explanation}
              </p>
            </CardFace>
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm text-ink-soft hover:bg-paper-sunken hover:text-ink"
            >
              <Undo2 className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
              {t("flashcards.back")}
            </button>
          ) : null}
          <Link
            href={source}
            className="inline-flex h-10 items-center rounded-xl px-3 text-sm text-ink-soft hover:bg-paper-sunken hover:text-ink"
          >
            {card.page
              ? t("flashcards.sourcePage", { page: card.page })
              : t("flashcards.source")}
          </Link>
        </div>

        {flipped ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onMark("review")}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-warm-300 bg-warm-50 px-4 text-sm font-semibold text-warm-900 transition-colors hover:bg-warm-100"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {t("flashcards.reviewAgain")}
              <kbd className="hidden rounded border border-warm-300 px-1 text-[11px] font-normal sm:inline">
                1
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => onMark("known")}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {t("flashcards.gotIt")}
              <kbd className="hidden rounded border border-primary-foreground/40 px-1 text-[11px] font-normal sm:inline">
                2
              </kbd>
            </button>
          </div>
        ) : (
          <button type="button" onClick={onFlip} className={btnPrimary}>
            {t("flashcards.showAnswer")}
            <kbd className="hidden rounded border border-primary-foreground/40 px-1 text-[11px] font-normal sm:inline">
              {t("flashcards.spaceKey")}
            </kbd>
          </button>
        )}
      </div>
    </div>
  );
}

function CardFace({ children, back = false, hidden, style }) {
  return (
    <div
      aria-hidden={hidden}
      className="shadow-soft absolute inset-0 overflow-y-auto rounded-2xl border border-border bg-paper-raised px-6 pt-4 pb-12 [backface-visibility:hidden]"
      style={{ ...style, transform: back ? "rotateY(180deg)" : undefined }}
    >
      {children}
    </div>
  );
}

function CardHeader({ card, label }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3 text-[12px] text-ink-muted">
      <span className="font-medium text-warm-800">{label}</span>
      <span dir="auto" className="truncate">
        {card.materialTitle}
        {card.page ? ` · ${card.page}` : ""}
      </span>
    </div>
  );
}
