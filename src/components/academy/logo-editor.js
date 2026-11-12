"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  COVER_OUTPUT,
  COVER_ZOOM,
  LOGO_OUTPUT_SIZE,
  LOGO_ZOOM,
  clampCoverOffset,
  clampZoom,
  placeCover,
  placeLogo,
} from "@/lib/academies/logo-canvas";
import { btnPrimary, btnSecondary, btnIcon, cx } from "@/components/courses/ui";

const ARROW_STEP = 8;
const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Light/dark squares so transparent parts of the logo are visible. */
const CHECKERBOARD =
  "repeating-conic-gradient(var(--color-paper-sunken) 0% 25%, var(--color-paper) 0% 50%) 50% / 24px 24px";

/** JPEG quality for covers: a 1600×400 banner stays far below the bucket's 2 MB. */
const COVER_QUALITY = 0.9;

/**
 * logo:  square transparent PNG that can be zoomed out (contain).
 * cover: 4:1 JPEG banner that always fills its frame, so the pan is clamped.
 */
const SHAPES = {
  logo: {
    width: LOGO_OUTPUT_SIZE,
    height: LOGO_OUTPUT_SIZE,
    zoom: LOGO_ZOOM,
    type: "image/png",
    ext: "png",
    place: (image, canvas, zoom, offset) =>
      placeLogo({
        imageWidth: image.naturalWidth,
        imageHeight: image.naturalHeight,
        size: canvas.width,
        zoom,
        offset,
      }),
    clampOffset: (_image, _zoom, offset) => offset,
    dialogClass: "w-[min(26rem,calc(100vw-2rem))]",
    canvasClass: "aspect-square w-64",
    background: CHECKERBOARD,
    messages: {
      title: "title",
      hint: "hint",
      canvasLabel: "canvasLabel",
      size: "size",
      apply: "apply",
    },
  },
  cover: {
    width: COVER_OUTPUT.width,
    height: COVER_OUTPUT.height,
    zoom: COVER_ZOOM,
    type: "image/jpeg",
    ext: "jpg",
    place: (image, canvas, zoom, offset) =>
      placeCover({
        imageWidth: image.naturalWidth,
        imageHeight: image.naturalHeight,
        width: canvas.width,
        height: canvas.height,
        zoom,
        offset,
      }),
    clampOffset: (image, zoom, offset) =>
      clampCoverOffset({
        imageWidth: image.naturalWidth,
        imageHeight: image.naturalHeight,
        zoom,
        offset,
      }),
    dialogClass: "w-[min(44rem,calc(100vw-2rem))]",
    canvasClass: "aspect-[4/1] w-full",
    background: "var(--color-paper-sunken)",
    messages: {
      title: "coverTitle",
      hint: "coverHint",
      canvasLabel: "coverCanvasLabel",
      size: "coverSize",
      apply: "coverApply",
    },
  },
};

function draw(canvas, shape, image, zoom, offset) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  const p = shape.place(image, canvas, zoom, offset);
  ctx.drawImage(image, p.x, p.y, p.width, p.height);
}

/**
 * Canvas editor that opens after a logo or cover is picked or dropped: drag to
 * move, slider/buttons to resize. The canvas is drawn at the export size, so
 * "Use this …" exports exactly what is shown (see SHAPES for the format).
 */
export function LogoEditor({
  file,
  shape: shapeName = "logo",
  onCancel,
  onApply,
}) {
  const t = useTranslations("Academy.editor");
  const shape = SHAPES[shapeName];
  const m = shape.messages;
  const dialogRef = useRef(null);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);
  const [image, setImage] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    // Revoking the URL on cleanup makes a still-loading image fail; ignore
    // events from a cancelled load (e.g. Strict Mode's double effect run).
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      if (!cancelled) setImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setLoadFailed(true);
    };
    img.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Zooming out can leave a cover's pan past the edge; always work from the in-range pan.
  const shown = image ? shape.clampOffset(image, zoom, offset) : offset;

  useEffect(() => {
    if (image && canvasRef.current)
      draw(canvasRef.current, shape, image, zoom, offset);
  }, [shape, image, zoom, offset]);

  function onPointerDown(e) {
    if (!image) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      start: shown,
      // Screen pixels -> export pixels (the canvas is shown smaller than it is).
      scale: shape.width / e.currentTarget.getBoundingClientRect().width,
    };
  }

  function onPointerMove(e) {
    const drag = dragRef.current;
    if (!drag) return;
    setOffset(
      shape.clampOffset(image, zoom, {
        x: drag.start.x + (e.clientX - drag.x) * drag.scale,
        y: drag.start.y + (e.clientY - drag.y) * drag.scale,
      }),
    );
  }

  function endDrag() {
    dragRef.current = null;
  }

  function onKeyDown(e) {
    const dir = ARROWS[e.key];
    if (!dir || !image) return;
    e.preventDefault();
    setOffset(
      shape.clampOffset(image, zoom, {
        x: shown.x + dir[0] * ARROW_STEP,
        y: shown.y + dir[1] * ARROW_STEP,
      }),
    );
  }

  function apply() {
    setExporting(true);
    canvasRef.current.toBlob(
      (blob) => {
        if (!blob) {
          setExporting(false);
          setLoadFailed(true);
          return;
        }
        const name = file.name.replace(/\.[^.]*$/, "") + "." + shape.ext;
        onApply(new File([blob], name, { type: shape.type }));
      },
      shape.type,
      COVER_QUALITY,
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="logo-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className={cx(
        "shadow-soft m-auto rounded-2xl border border-border bg-paper-raised p-5 text-ink backdrop:bg-black/50 sm:p-6",
        shape.dialogClass,
      )}
    >
      <h2 id="logo-editor-title" className="text-base font-semibold text-ink">
        {t(m.title)}
      </h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
        {t(m.hint)}
      </p>

      <div className="mt-4 flex justify-center">
        {loadFailed ? (
          <p role="alert" className="py-16 text-center text-sm text-danger">
            {t("loadFailed")}
          </p>
        ) : (
          <canvas
            ref={canvasRef}
            width={shape.width}
            height={shape.height}
            tabIndex={0}
            role="img"
            aria-label={t(m.canvasLabel)}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
            style={{ background: shape.background }}
            className={cx(
              shape.canvasClass,
              "max-w-full cursor-grab touch-none rounded-xl border border-border outline-none focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing",
            )}
          />
        )}
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z - 0.1, shape.zoom))}
          disabled={!image || zoom <= shape.zoom.min}
          aria-label={t("zoomOut")}
          className={btnIcon}
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </button>
        <label htmlFor="logo-editor-zoom" className="sr-only">
          {t(m.size)}
        </label>
        <input
          id="logo-editor-zoom"
          type="range"
          min={shape.zoom.min}
          max={shape.zoom.max}
          step={shape.zoom.step}
          value={zoom}
          onChange={(e) =>
            setZoom(clampZoom(Number(e.target.value), shape.zoom))
          }
          disabled={!image}
          className="min-w-0 flex-1 accent-primary"
        />
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z + 0.1, shape.zoom))}
          disabled={!image || zoom >= shape.zoom.max}
          aria-label={t("zoomIn")}
          className={btnIcon}
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
        <span
          className="w-12 text-end text-[13px] text-ink-soft tabular-nums"
          dir="ltr"
        >
          {Math.round(zoom * 100)}%
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setOffset({ x: 0, y: 0 });
          }}
          disabled={!image}
          className={btnSecondary}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t("reset")}
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={btnSecondary}>
            {t("cancel")}
          </button>
          <button
            type="button"
            onClick={apply}
            disabled={!image || exporting}
            className={btnPrimary}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {t(m.apply)}
          </button>
        </div>
      </div>
    </dialog>
  );
}
