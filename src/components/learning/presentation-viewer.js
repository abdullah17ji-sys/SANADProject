"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize,
  Minimize,
  TriangleAlert,
} from "lucide-react";
import { cx } from "@/components/courses/ui";

const SLIDE = ".pptx-preview-slide-wrapper";
// pptx-preview draws the deck in its own scrolling wrapper, one slide tall.
const WRAPPER = ".pptx-preview-wrapper";

/**
 * Shows a PowerPoint (.pptx) inside the page: browsers can't display one in a frame, so
 * they download it instead. The file is rendered here, in the browser, with pptx-preview
 * (loaded only when a presentation is opened). Nothing is sent to an outside viewer.
 *
 * A toolbar shows "Slide n of N" (following the scroll), previous / next, a slide number
 * to jump to, and full screen. `page` (1-based) opens at that slide, e.g. from an AI
 * citation "p. 31".
 */
export function PresentationViewer({ url, title, page = null }) {
  const t = useTranslations("Learning");
  const frame = useRef(null);
  const box = useRef(null);
  const [state, setState] = useState("loading"); // loading | ready | error
  const [width, setWidth] = useState(0);
  const [count, setCount] = useState(0);
  const [current, setCurrent] = useState(1);
  const [jump, setJump] = useState("");
  const [fullscreen, setFullscreen] = useState(false);

  // Slides are drawn at a fixed size, so follow the column's width (debounced).
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    let timer;
    const observer = new ResizeObserver(([entry]) => {
      clearTimeout(timer);
      timer = setTimeout(
        () => setWidth(Math.floor(entry.contentRect.width) - 2),
        150,
      );
    });
    observer.observe(el);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  const slides = () => box.current?.querySelectorAll(SLIDE) ?? [];

  const goTo = useCallback((n, smooth = true) => {
    const list = box.current?.querySelectorAll(SLIDE) ?? [];
    const el = box.current?.querySelector(WRAPPER);
    if (!list.length || !el) return;
    const index = Math.min(Math.max(1, n), list.length);
    el.scrollTo({
      top: list[index - 1].offsetTop,
      behavior: smooth ? "smooth" : "auto",
    });
    setCurrent(index);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || !width) return undefined;
    let cancelled = false;
    let previewer = null;
    // Keep the slide the reader was on when the size changes (e.g. full screen).
    const keep = current;

    (async () => {
      setState("loading");
      try {
        const [{ init }, response] = await Promise.all([
          import("pptx-preview"),
          fetch(url),
        ]);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        if (cancelled) return;
        el.replaceChildren();
        // 16:9 slides; in full screen, as large as fits under the toolbar.
        const maxH = document.fullscreenElement
          ? window.innerHeight - 52
          : Infinity;
        const w = Math.floor(Math.min(width, (maxH * 16) / 9));
        previewer = init(el, {
          width: w,
          height: Math.round((w * 9) / 16),
          mode: "list",
        });
        await previewer.preview(data);
        if (cancelled) return;
        setCount(el.querySelectorAll(SLIDE).length);
        setState("ready");
        const start = keep > 1 ? keep : page && page > 1 ? page : 1;
        if (start > 1) requestAnimationFrame(() => goTo(start, false));
      } catch (error) {
        console.error(
          "[lessons] presentation failed to render:",
          error?.message,
        );
        if (!cancelled) setState("error");
      }
    })();

    return () => {
      cancelled = true;
      try {
        previewer?.destroy();
      } catch {}
    };
    // `current` is read once per render pass on purpose (keep position on resize).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, width, page, goTo]);

  // "Slide n of N" follows the scroll: the slide whose top passed 40% of the view.
  useEffect(() => {
    const el = box.current?.querySelector(WRAPPER);
    if (!el || state !== "ready") return undefined;
    let frameId = 0;
    const onScroll = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        const list = el.querySelectorAll(SLIDE);
        const line = el.getBoundingClientRect().top + el.clientHeight * 0.5;
        let n = 1;
        list.forEach((s, i) => {
          if (s.getBoundingClientRect().top <= line) n = i + 1;
        });
        setCurrent(n);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frameId);
      el.removeEventListener("scroll", onScroll);
    };
  }, [state, width]);

  useEffect(() => {
    const sync = () =>
      setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  function onKeyDown(e) {
    if (e.target.tagName === "INPUT") return;
    // Next / previous slide follows reading order, so arrows flip in Arabic.
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const next = ["PageDown", "ArrowDown", rtl ? "ArrowLeft" : "ArrowRight"];
    const prev = ["PageUp", "ArrowUp", rtl ? "ArrowRight" : "ArrowLeft"];
    if (next.includes(e.key)) {
      e.preventDefault();
      goTo(current + 1);
    } else if (prev.includes(e.key)) {
      e.preventDefault();
      goTo(current - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      goTo(1);
    } else if (e.key === "End") {
      e.preventDefault();
      goTo(slides().length);
    }
  }

  const ready = state === "ready" && count > 0;

  return (
    <div
      ref={frame}
      onKeyDown={onKeyDown}
      className={cx(
        "flex flex-col overflow-hidden rounded-xl border border-border bg-paper-sunken",
        fullscreen && "rounded-none border-0",
      )}
    >
      {/* Toolbar */}
      <div className="flex items-center gap-2 border-b border-border bg-paper-raised px-2 py-1.5">
        <button
          type="button"
          onClick={() => goTo(current - 1)}
          disabled={!ready || current <= 1}
          aria-label={t("player.prevSlide")}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(jump);
            if (Number.isInteger(n)) goTo(n);
            setJump("");
          }}
          className="flex items-center gap-1.5 text-[13px] text-ink-soft"
        >
          <label htmlFor={`slide-jump-${url.length}`} className="sr-only">
            {t("player.goToSlide")}
          </label>
          <span aria-hidden="true">{t("player.slide")}</span>
          <input
            id={`slide-jump-${url.length}`}
            inputMode="numeric"
            disabled={!ready}
            value={jump}
            placeholder={String(current)}
            onChange={(e) =>
              setJump(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))
            }
            onBlur={() => setJump("")}
            className="h-8 w-12 rounded-md border border-border bg-paper px-1 text-center text-ink tabular-nums outline-none placeholder:text-ink focus:border-primary/60"
          />
          <span className="tabular-nums" aria-live="polite">
            {ready ? t("player.ofSlides", { count }) : "…"}
          </span>
        </form>
        <button
          type="button"
          onClick={() => goTo(current + 1)}
          disabled={!ready || current >= count}
          aria-label={t("player.nextSlide")}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
        {ready ? (
          <span
            className="mx-1 hidden h-1.5 flex-1 overflow-hidden rounded-full bg-paper-sunken sm:block"
            aria-hidden="true"
          >
            <span
              className="block h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${(current / count) * 100}%` }}
            />
          </span>
        ) : (
          <span className="flex-1" />
        )}
        <button
          type="button"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen?.().catch(() => {})
              : frame.current?.requestFullscreen?.().catch(() => {})
          }
          aria-label={
            fullscreen ? t("player.exitFullscreen") : t("player.fullscreen")
          }
          title={
            fullscreen ? t("player.exitFullscreen") : t("player.fullscreen")
          }
          className="ms-auto inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-paper-sunken hover:text-ink"
        >
          {fullscreen ? (
            <Minimize className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Maximize className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {state === "error" ? (
        <p className="m-3 flex items-start gap-2 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3 text-sm text-warm-900">
          <TriangleAlert
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {t("player.slidesFailed")}
        </p>
      ) : null}

      <div className="relative">
        {state === "loading" ? (
          <div className="absolute inset-0 z-10 flex min-h-64 items-center justify-center bg-paper-sunken/80">
            <span className="inline-flex items-center gap-2 text-sm text-ink-soft">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t("player.loadingSlides")}
            </span>
          </div>
        ) : null}
        <div
          ref={box}
          role="region"
          tabIndex={0}
          aria-label={
            ready ? t("player.slidesLabel", { title, current, count }) : title
          }
          className={cx(
            "flex min-h-64 w-full justify-center bg-black outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            fullscreen && "h-[calc(100vh-3.25rem)] items-center",
          )}
        />
      </div>
    </div>
  );
}
