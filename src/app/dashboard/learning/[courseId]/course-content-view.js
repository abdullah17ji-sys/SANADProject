"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Circle,
  File,
  FileText,
  Image as ImageIcon,
  Loader2,
  Presentation,
  Video,
} from "lucide-react";
import { materialCompletionAction } from "./actions";
import {
  btnPrimary,
  btnSecondary,
  cx,
  formatBytes,
} from "@/components/courses/ui";
import { ProgressBar } from "@/components/courses/progress-bar";
import { PresentationViewer } from "@/components/learning/presentation-viewer";
import { viewerKind } from "@/lib/learning/viewer-kind";

const TYPE_ICONS = {
  pdf: FileText,
  document: FileText,
  video: Video,
  image: ImageIcon,
  presentation: Presentation,
  other: File,
};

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

  return (
    <div className="flex min-h-full flex-col">
      {/* Body: sidebar + content pane */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
        {/* Sidebar: material list */}
        <aside className="w-full shrink-0 border-b border-border lg:w-72 lg:border-e lg:border-b-0 lg:border-border">
          <div className="p-4">
            {course.progress && course.materials.length > 0 ? (
              <div className="mb-4 space-y-1.5">
                <div className="flex items-baseline justify-between text-[13px]">
                  <span className="text-ink-soft">
                    {t("course.progressTitle")}
                  </span>
                  <span className="font-semibold text-ink tabular-nums">
                    {course.progress.percent}%
                  </span>
                </div>
                <ProgressBar
                  percent={course.progress.percent}
                  label={t("course.progressTitle")}
                />
              </div>
            ) : null}

            {course.materials.length === 0 ? (
              <p className="text-sm text-ink-muted">
                {t("course.noMaterials")}
              </p>
            ) : (
              <ol className="space-y-0.5">
                {course.materials.map((m, i) => {
                  const Icon = TYPE_ICONS[m.type] ?? File;
                  const isSelected = m.id === selectedId;
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(m.id)}
                        className={cx(
                          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition-colors",
                          isSelected
                            ? "bg-primary/10"
                            : "hover:bg-paper-sunken",
                        )}
                      >
                        <span className="w-5 shrink-0 text-center text-[12px] text-ink-faint tabular-nums">
                          {i + 1}
                        </span>
                        <span
                          className={cx(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                            isSelected
                              ? "bg-primary/15 text-primary"
                              : "bg-paper-sunken text-ink-soft",
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cx(
                              "block truncate text-[13px] font-medium",
                              isSelected ? "text-primary" : "text-ink",
                            )}
                          >
                            {m.title}
                          </span>
                          <span className="block text-[11px] text-ink-muted">
                            {tc(`materials.types.${m.type}`)}
                            {m.sizeBytes != null
                              ? ` · ${formatBytes(m.sizeBytes, locale)}`
                              : ""}
                          </span>
                        </span>
                        {m.completed ? (
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-success"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </aside>

        {/* Content pane */}
        <main className="flex min-w-0 flex-1 flex-col">
          {selectedMaterial ? (
            <>
              <div className="flex-1 p-4 sm:p-6">
                <p className="mb-1 text-[12px] tracking-wide text-ink-muted uppercase">
                  {tc(`materials.types.${selectedMaterial.type}`)}
                </p>
                <h2 className="mb-4 text-lg font-semibold text-ink">
                  {selectedMaterial.title}
                </h2>
                <MaterialViewer
                  material={selectedMaterial}
                  page={
                    selectedMaterial.id === initialMaterialId
                      ? initialPage
                      : null
                  }
                />
              </div>

              {/* Bottom bar: navigation + mark-done */}
              <div className="border-t border-border px-4 py-3 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {prevMaterial ? (
                      <button
                        type="button"
                        onClick={() => setSelectedId(prevMaterial.id)}
                        className={cx(btnSecondary, "gap-1")}
                      >
                        <ChevronLeft
                          className="h-4 w-4 rtl:rotate-180"
                          aria-hidden="true"
                        />
                        {t("player.prev")}
                      </button>
                    ) : null}
                    {nextMaterial ? (
                      <button
                        type="button"
                        onClick={() => setSelectedId(nextMaterial.id)}
                        className={cx(btnPrimary, "gap-1")}
                      >
                        {t("player.next")}
                        <ChevronRight
                          className="h-4 w-4 rtl:rotate-180"
                          aria-hidden="true"
                        />
                      </button>
                    ) : null}
                  </div>

                  {/* Progress rows only exist for enrolled students, not the owner preview */}
                  {course.progress ? (
                    <CompletionToggle
                      key={selectedMaterial.id}
                      courseId={course.id}
                      material={selectedMaterial}
                    />
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <p className="text-base font-medium text-ink">
                {t("player.noMaterialTitle")}
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {t("player.noMaterialBody")}
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

/** Renders the material content inline based on its type. */
function MaterialViewer({ material, page = null }) {
  const t = useTranslations("Learning");

  if (!material.url) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border">
        <p className="text-sm text-ink-muted">{t("player.noUrl")}</p>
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
        className="w-full rounded-xl bg-black"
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
        className="w-full rounded-xl border border-border"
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
          className="max-h-[70vh] max-w-full rounded-xl object-contain"
        />
      </div>
    );
  }

  // A file the browser can't show in the page (e.g. .docx, .ppt): say so, offer it.
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
      <File className="h-7 w-7 text-ink-faint" aria-hidden="true" />
      <p className="text-sm font-medium text-ink">
        {t("player.cantPreviewTitle")}
      </p>
      <p className="max-w-sm text-[13px] text-ink-soft">
        {t("player.cantPreviewBody")}
      </p>
      <a
        href={material.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cx(btnSecondary, "gap-1.5")}
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        {t("player.download")}
      </a>
    </div>
  );
}

/** "Mark as done" toggle for the currently-viewed material. Mirrors StudentCourseView. */
function CompletionToggle({ courseId, material }) {
  const t = useTranslations("Learning");
  const [state, formAction, pending] = useActionState(
    materialCompletionAction,
    {},
  );
  const done = material.completed;
  const Icon = pending ? Loader2 : done ? CheckCircle2 : Circle;

  return (
    <form action={formAction} className="contents">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="materialId" value={material.id} />
      <input type="hidden" name="completed" value={done ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        aria-pressed={done}
        aria-label={t(done ? "course.markNotDoneAria" : "course.markDoneAria", {
          title: material.title,
        })}
        className={cx(
          "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors disabled:opacity-60",
          done
            ? "text-success hover:bg-success/10"
            : "text-ink-soft hover:bg-paper-sunken hover:text-ink",
        )}
      >
        <Icon
          className={cx("h-4 w-4", pending && "animate-spin")}
          aria-hidden="true"
        />
        {t(done ? "course.done" : "course.markDone")}
      </button>
      {state?.error ? (
        <p role="alert" className="basis-full text-[12px] text-danger">
          {t(
            "errors." +
              (["not_enrolled", "not_found", "unauthenticated"].includes(
                state.error,
              )
                ? state.error
                : "unknown"),
          )}
        </p>
      ) : null}
    </form>
  );
}
