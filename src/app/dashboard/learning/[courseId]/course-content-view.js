"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  Download,
  File,
} from "lucide-react";
import { CompletionToggle } from "@/components/learning/completion-toggle";
import { cx, formatBytes } from "@/components/courses/ui";
import { ProgressBar } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { EmptyCard } from "@/components/ui/states";
import { PresentationViewer } from "@/components/learning/presentation-viewer";
import { viewerKind } from "@/lib/learning/viewer-kind";

export function CourseContentView({
  course,
  initialMaterialId,
  initialPage = null,
}) {
  const t = useTranslations("Learning");
  const tc = useTranslations("Courses");
  const locale = useLocale();

  // Without ?m=, open where the student left off: the first material not marked done.
  const firstId =
    initialMaterialId ??
    course.materials.find((m) => !m.completed)?.id ??
    course.materials[0]?.id ??
    null;
  const [selectedId, setSelectedId] = useState(firstId);

  const selectedMaterial =
    course.materials.find((m) => m.id === selectedId) ?? null;
  const selectedIdx = course.materials.findIndex((m) => m.id === selectedId);
  const prevMaterial =
    selectedIdx > 0 ? course.materials[selectedIdx - 1] : null;
  const nextMaterial =
    selectedIdx < course.materials.length - 1
      ? course.materials[selectedIdx + 1]
      : null;

  // TODO: sync selectedId into the URL (?m=<id>) for bookmarking without full navigation

  const typeLabel = (m) =>
    [
      tc(`materials.types.${m.type}`),
      m.sizeBytes != null ? formatBytes(m.sizeBytes, locale) : null,
    ]
      .filter(Boolean)
      .join(" - ");

  return (
    <div className="mx-auto grid w-full max-w-7xl flex-1 items-start gap-8 p-4 sm:p-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
      {/* Lesson list (60:263): big numerals, the open lesson on soft gold. */}
      <nav aria-label={tc("materials.title")} className="min-w-0">
        {course.progress && course.materials.length > 0 ? (
          <div className="mb-5">
            <p className="mb-2 flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink-soft">{t("course.progressTitle")}</span>
              <span className="font-bold text-ink tabular-nums">
                {t("course.progressCount", {
                  done: course.progress.completedCount,
                  total: course.progress.totalCount,
                })}
              </span>
            </p>
            <ProgressBar
              percent={course.progress.percent}
              label={t("course.progressTitle")}
            />
          </div>
        ) : null}

        {course.materials.length === 0 ? (
          <p className="text-base text-ink-muted">{t("course.noMaterials")}</p>
        ) : (
          <ol className="space-y-1">
            {course.materials.map((m, i) => {
              const isSelected = m.id === selectedId;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    aria-current={isSelected ? "true" : undefined}
                    className={cx(
                      "flex min-h-11 w-full items-start gap-4 rounded-2xl px-4 py-3 text-start transition-colors",
                      isSelected ? "bg-warm-50" : "hover:bg-paper-sunken",
                    )}
                  >
                    <span
                      className={cx(
                        "w-7 shrink-0 text-3xl leading-none font-light tabular-nums rtl:font-normal",
                        isSelected ? "text-gold-text" : "text-ink-muted",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        dir="auto"
                        className="block text-base font-bold break-words text-ink"
                      >
                        {m.title}
                      </span>
                      <span className="block text-sm text-ink-muted">
                        {typeLabel(m)}
                      </span>
                    </span>
                    {m.completed ? (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-success"
                        aria-label={t("course.done")}
                        role="img"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </nav>

      {/* The open lesson. The shell already renders <main>. */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-paper-raised">
        {selectedMaterial ? (
          <>
            <div className="px-5 pt-5 sm:px-6">
              <p className="text-sm text-ink-muted">
                {t("course.lessonLabel", { n: selectedIdx + 1 })}
                {" - "}
                {tc(`materials.types.${selectedMaterial.type}`)}
              </p>
              <h2
                dir="auto"
                className="mt-1 font-display text-2xl break-words text-ink"
              >
                {selectedMaterial.title}
              </h2>
            </div>
            <div className="mt-5 flex-1 bg-paper-sunken p-4 sm:p-6">
              <MaterialViewer
                material={selectedMaterial}
                page={
                  selectedMaterial.id === initialMaterialId ? initialPage : null
                }
              />
            </div>

            {/* Bottom bar: mark done, then previous and next. */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
              {/* Progress rows only exist for enrolled students, not the owner preview */}
              {course.progress ? (
                <CompletionToggle
                  key={selectedMaterial.id}
                  courseId={course.id}
                  material={selectedMaterial}
                />
              ) : (
                <span />
              )}
              <div className="flex flex-wrap items-center gap-2">
                {prevMaterial ? (
                  <Button
                    kind="outline"
                    onClick={() => setSelectedId(prevMaterial.id)}
                  >
                    <ArrowLeft
                      className="h-4 w-4 rtl:-scale-x-100"
                      aria-hidden="true"
                    />
                    {t("player.prev")}
                  </Button>
                ) : null}
                {nextMaterial ? (
                  <Button
                    kind="dark"
                    onClick={() => setSelectedId(nextMaterial.id)}
                  >
                    {t("player.next")}
                    <ArrowRight
                      className="h-4 w-4 rtl:-scale-x-100"
                      aria-hidden="true"
                    />
                  </Button>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <div className="p-6">
            <EmptyCard
              as="h2"
              icon={BookOpenText}
              title={t("player.noMaterialTitle")}
              body={t("player.noMaterialBody")}
            />
          </div>
        )}
      </section>
    </div>
  );
}

/** Renders the material content inline based on its type. */
function MaterialViewer({ material, page = null }) {
  const t = useTranslations("Learning");

  if (!material.url) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border-2 border-dashed border-border-strong">
        <p className="text-base text-ink-soft">{t("player.noUrl")}</p>
      </div>
    );
  }

  const kind = viewerKind(material);

  if (kind === "video") {
    return (
      <video
        key={material.id}
        controls
        src={material.url}
        className="w-full rounded-2xl bg-black"
        style={{ maxHeight: "70vh" }}
      />
    );
  }

  if (kind === "pdf") {
    // TODO: Safari/iOS may block cross-origin iframes for Supabase Storage URLs.
    //       If needed, add /api/proxy/material/[id] that pipes the signed URL server-side.
    return (
      <iframe
        key={material.id}
        src={page ? `${material.url}#page=${page}` : material.url}
        title={material.title}
        className="w-full rounded-2xl border border-border bg-paper-raised"
        style={{ height: "70vh" }}
      />
    );
  }

  if (kind === "slides") {
    return (
      <PresentationViewer
        key={material.id}
        url={material.url}
        title={material.title}
        page={page}
      />
    );
  }

  if (kind === "image") {
    return (
      <div className="flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={material.id}
          src={material.url}
          alt={material.title}
          className="max-h-[70vh] max-w-full rounded-2xl object-contain"
        />
      </div>
    );
  }

  // A file the browser can't show in the page (e.g. .docx, .ppt): say so, offer it.
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border-strong px-6 py-12 text-center">
      <File className="h-7 w-7 text-ink-muted" aria-hidden="true" />
      <p className="text-lg font-bold text-ink">
        {t("player.cantPreviewTitle")}
      </p>
      <p className="max-w-sm text-base text-ink-soft">
        {t("player.cantPreviewBody")}
      </p>
      <a
        href={material.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-current px-6 text-base font-bold text-ink hover:bg-ink/5"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        {t("player.download")}
      </a>
    </div>
  );
}
