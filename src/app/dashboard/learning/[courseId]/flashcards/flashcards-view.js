"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Check,
  FileText,
  GalleryVerticalEnd,
  Loader2,
  RotateCcw,
  Shuffle,
  Undo2,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { ProgressBar, StepBar } from "@/components/ui/progress";
import { Tag } from "@/components/ui/tag";
import { EmptyCard, InlineError } from "@/components/ui/states";
import {
  markFlashcardAction,
  prepareFlashcardsAction,
  restartFlashcardsAction,
} from "./actions";

const POLL_MS = 6000;
const MAX_POLLS = 40; // about 4 minutes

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

  if (deck.cards.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl flex-1 p-4 sm:p-8">
        {deck.preview ? <PreviewNote /> : null}
        <EmptyDeck deck={deck} preparing={preparing} />
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-7xl flex-1 items-start gap-8 p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        {deck.preview ? <PreviewNote /> : null}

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
          <FlashcardStudy
            courseId={courseId}
            card={current}
            position={index + 1}
            total={queue.length}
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
          <InlineError className="mt-4">
            {t("flashcards.saveError")}
          </InlineError>
        ) : null}
      </div>

      <aside className="space-y-4">
        <DeckPanel total={deck.cards.length} counts={counts} />
        {preparing ? <PreparingNote count={deck.preparing} /> : null}
      </aside>
    </div>
  );
}

/** The deck at a glance (67:331): cards, learned, to review. */
function DeckPanel({ total, counts }) {
  const t = useTranslations("StudentAI");
  const items = [
    { key: "cards", value: total, tone: "text-ink" },
    { key: "learned", value: counts.known, tone: "text-primary" },
    { key: "review", value: counts.review, tone: "text-gold-text" },
  ];
  return (
    <section
      aria-labelledby="deck-title"
      className="rounded-3xl border border-border bg-paper-raised p-6"
    >
      <h2 id="deck-title" className="font-display text-xl text-ink">
        {t("flashcards.deckTitle")}
      </h2>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        {items.map((item) => (
          <div key={item.key} className="flex min-w-0 flex-col">
            <dt className="text-sm text-ink-muted">
              {t(`flashcards.stats.${item.key}`)}
            </dt>
            <dd
              className={cx(
                "order-first text-4xl leading-tight font-light tabular-nums rtl:font-normal",
                item.tone,
              )}
            >
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PreviewNote() {
  const t = useTranslations("StudentAI");
  return (
    <p className="mb-6 rounded-2xl border border-warm bg-warm-50 px-5 py-4 text-base text-ink">
      {t("flashcards.previewNote")}
    </p>
  );
}

function PreparingNote({ count }) {
  const t = useTranslations("StudentAI");
  return (
    <p
      role="status"
      className="flex items-start gap-3 rounded-2xl bg-paper-sunken px-5 py-4 text-sm text-ink-soft"
    >
      <Loader2
        className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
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
    <EmptyCard
      as="h2"
      icon={preparing ? Loader2 : GalleryVerticalEnd}
      title={t(`flashcards.empty.${key}.title`)}
      body={t(`flashcards.empty.${key}.body`)}
    />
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
  // The last mark unmounts the card: land focus on the summary instead of <body>.
  const doneRef = useRef(null);
  useEffect(() => {
    if (finished) doneRef.current?.focus();
  }, [finished]);

  return (
    <div className="space-y-8">
      {finished ? (
        <div
          ref={doneRef}
          tabIndex={-1}
          role="status"
          className="rounded-3xl bg-primary-soft px-6 py-6"
        >
          <h2 className="font-display text-2xl text-ink">
            {t("flashcards.doneTitle")}
          </h2>
          <p className="mt-1 text-base text-ink-soft">
            {t("flashcards.doneBody", {
              count: sessionLength,
              review: counts.review,
            })}
          </p>
        </div>
      ) : null}

      <fieldset>
        <legend className="mb-3 text-base font-bold text-ink">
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
            <Pill
              key={m.id}
              active={materialId === m.id}
              onClick={() => setMaterialId(m.id)}
              className="max-w-full"
            >
              <span dir="auto" className="truncate">
                {m.title}
              </span>
              <span className="tabular-nums">{m.count}</span>
            </Pill>
          ))}
        </div>
      </fieldset>

      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-base text-ink">
        <input
          type="checkbox"
          checked={onlyReview}
          onChange={(e) => setOnlyReview(e.target.checked)}
          className="h-5 w-5 accent-[hsl(var(--primary))]"
        />
        {t("flashcards.onlyReview", { count: counts.review })}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          kind="gold"
          disabled={!pool.length}
          onClick={() => onStart(false)}
        >
          {finished
            ? t("flashcards.studyAgain", { count: pool.length })
            : t("flashcards.study", { count: pool.length })}
        </Button>
        <Button
          kind="outline"
          disabled={pool.length < 2}
          onClick={() => onStart(true)}
        >
          <Shuffle className="h-5 w-5" aria-hidden="true" />
          {t("flashcards.shuffle")}
        </Button>
        {counts.known + counts.review > 0 ? (
          <button
            type="button"
            onClick={onRestart}
            disabled={restarting}
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-semibold text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:opacity-50"
          >
            {restarting ? (
              <Loader2
                className="h-5 w-5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            )}
            {t("flashcards.restart")}
          </button>
        ) : null}
      </div>
      {onlyReview && !pool.length ? (
        <p className="text-sm text-ink-muted">
          {t("flashcards.nothingToReview")}
        </p>
      ) : null}

      {deck.materials.some((m) => m.state === "failed") ? (
        <p className="text-sm text-ink-muted">{t("flashcards.someFailed")}</p>
      ) : null}
    </div>
  );
}

/** One card of a running session (67:331): count, step bar, flip card, marks. */
export function FlashcardStudy({
  courseId,
  card,
  position,
  total,
  flipped,
  onFlip,
  onMark,
  onBack,
  onStop,
}) {
  const t = useTranslations("StudentAI");
  const source = `/dashboard/learning/${courseId}?m=${card.materialId}${card.page ? `&p=${card.page}` : ""}`;
  const positionLabel = t("flashcards.position", { n: position, total });
  const cardRef = useRef(null);
  const markRef = useRef(null);
  // Where focus goes once the next render lands: the first mark after a flip,
  // the card after a mark, so it never drops to <body>.
  const focusNext = useRef(null);

  useEffect(() => {
    if (focusNext.current === "mark" && flipped) markRef.current?.focus();
    else if (focusNext.current === "card") cardRef.current?.focus();
    focusNext.current = null;
  }, [flipped, card.id]);

  function showAnswer() {
    focusNext.current = "mark";
    onFlip();
  }
  function markAs(status) {
    focusNext.current = "card";
    onMark(status);
  }

  // Shortcuts only while focus is inside the card area (WCAG 2.1.4):
  // 1 = review again, 2 = got it. Space and Enter flip through the card button.
  function onKeyDown(e) {
    if (!flipped || e.target.closest?.("input, textarea, select")) return;
    if (e.key === "1") {
      e.preventDefault();
      markAs("review");
    } else if (e.key === "2") {
      e.preventDefault();
      markAs("known");
    }
  }

  return (
    <div role="group" aria-label={positionLabel} onKeyDown={onKeyDown}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <p className="flex items-baseline gap-2">
          <span className="sr-only">{positionLabel}</span>
          <span
            aria-hidden="true"
            className="text-5xl leading-none font-light text-ink tabular-nums rtl:font-normal"
          >
            {position}
          </span>
          <span aria-hidden="true" className="text-base text-ink-muted">
            {t("flashcards.ofCards", { total })}
          </span>
        </p>
        <button
          type="button"
          onClick={onStop}
          className="inline-flex min-h-11 items-center rounded-full border-2 border-current px-5 text-base font-bold text-ink hover:bg-ink/5"
        >
          {t("flashcards.stop")}
        </button>
      </div>
      {total <= 30 ? (
        <StepBar
          total={total}
          done={position - 1}
          current={position - 1}
          label={positionLabel}
          className="mb-5"
        />
      ) : (
        <ProgressBar
          percent={((position - 1) / total) * 100}
          label={positionLabel}
          className="mb-5"
        />
      )}

      {/* The faces are siblings of the flip button, so their text stays readable.
          A click anywhere on the card flips it; the keyboard uses the button. */}
      <div
        className="relative h-[24rem] cursor-pointer [perspective:1600px] sm:h-[22rem]"
        onClick={onFlip}
      >
        <div
          className="relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none"
          style={{ transform: flipped ? "rotateY(180deg)" : "none" }}
        >
          <CardFace hidden={flipped}>
            <CardHeader card={card} label={t("flashcards.question")} />
            <p
              dir="auto"
              className="mt-8 text-center font-display text-3xl leading-snug text-ink sm:text-4xl"
            >
              {card.question}
            </p>
            <p className="absolute inset-x-6 bottom-5 text-center text-sm text-ink-muted">
              {t("flashcards.tapToFlip")}
            </p>
          </CardFace>
          <CardFace back hidden={!flipped}>
            <CardHeader card={card} label={t("flashcards.answer")} answer />
            <p
              dir="auto"
              className="mt-6 text-center font-display text-3xl leading-tight text-ink"
            >
              {card.term}
            </p>
            <p
              dir="auto"
              className="mt-3 text-center text-lg leading-8 text-ink-soft"
            >
              {card.explanation}
            </p>
          </CardFace>
        </div>
        {/* No onClick of its own: its click bubbles to the card, which flips once. */}
        <button
          ref={cardRef}
          type="button"
          aria-pressed={flipped}
          aria-label={t("flashcards.flip")}
          className="pointer-events-none absolute inset-0 rounded-3xl"
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {flipped
          ? `${t("flashcards.answer")}: ${card.term}. ${card.explanation}`
          : `${t("flashcards.question")}: ${card.question}`}
      </p>

      {flipped ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Button
            ref={markRef}
            kind="outline"
            onClick={() => markAs("review")}
            className="text-ink"
          >
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            {t("flashcards.reviewAgain")}
            <kbd className="hidden rounded-lg border border-current px-1.5 text-sm font-normal sm:inline">
              1
            </kbd>
          </Button>
          <Button kind="gold" onClick={() => markAs("known")}>
            <Check className="h-5 w-5" aria-hidden="true" />
            {t("flashcards.gotIt")}
            <kbd className="hidden rounded-lg border border-current px-1.5 text-sm font-normal sm:inline">
              2
            </kbd>
          </Button>
        </div>
      ) : (
        <div className="mt-4">
          <Button kind="dark" onClick={showAnswer} className="w-full">
            {t("flashcards.showAnswer")}
            <kbd className="hidden rounded-lg border border-current px-1.5 text-sm font-normal sm:inline">
              {t("flashcards.spaceKey")}
            </kbd>
          </Button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1">
        {onBack ? (
          <button
            type="button"
            onClick={() => {
              focusNext.current = "card";
              onBack();
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-semibold text-ink-soft hover:bg-paper-sunken hover:text-ink"
          >
            <Undo2 className="h-5 w-5 rtl:-scale-x-100" aria-hidden="true" />
            {t("flashcards.back")}
          </button>
        ) : null}
        <Link
          href={source}
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-semibold text-ink-soft hover:bg-paper-sunken hover:text-ink"
        >
          <FileText className="h-5 w-5" aria-hidden="true" />
          {card.page
            ? t("flashcards.sourcePage", { page: card.page })
            : t("flashcards.source")}
        </Link>
      </div>
    </div>
  );
}

function CardFace({ children, back = false, hidden }) {
  return (
    <div
      aria-hidden={hidden}
      className={cx(
        "absolute inset-0 overflow-y-auto rounded-3xl border-2 border-ink px-6 pt-5 pb-12 [backface-visibility:hidden]",
        back ? "bg-primary-soft" : "bg-paper-raised",
      )}
      style={{ transform: back ? "rotateY(180deg)" : undefined }}
    >
      {children}
    </div>
  );
}

function CardHeader({ card, label, answer = false }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Tag tone={answer ? "green" : "gold"}>{label}</Tag>
      <span dir="auto" className="truncate text-sm text-ink-muted">
        {card.materialTitle}
      </span>
    </div>
  );
}
