"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, Loader2, X } from "lucide-react";
import { lessonPreviewAction } from "@/app/dashboard/studio/[projectId]/builder-actions";
import { loadPreviewAction } from "@/app/dashboard/studio/[projectId]/video/actions";
import { PresentationViewer } from "@/components/learning/presentation-viewer";
import { QuizPreview } from "@/components/studio/assessments/quiz-preview";
import { LessonPlayer } from "@/components/studio/video/players";

/**
 * "Preview as student" for one step of a lesson, in a full-width panel:
 *  - content    -> the notes deck students receive, in the student presentation viewer
 *  - quiz       -> the quiz taken as a student (scored locally, nothing saved)
 *  - storyboard -> the video scenes played live (motion graphics, before rendering)
 *  - video      -> the rendered video in the same player students get
 */
export function StudentPreview({ projectId, lesson, step, onClose }) {
  const t = useTranslations("Studio.builder.preview");
  const panel = useRef(null);
  const [state, setState] = useState({ status: step === "content" ? "ready" : "loading" });

  useEffect(() => {
    panel.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (step === "content") return undefined;
    let cancelled = false;
    (async () => {
      let res;
      try {
        if (step === "storyboard") res = await loadPreviewAction(lesson.id);
        else res = await lessonPreviewAction(lesson.id, step);
      } catch {
        res = { ok: false };
      }
      if (!cancelled) setState(res?.ok ? { status: "ready", data: res } : { status: "error" });
    })();
    return () => {
      cancelled = true;
    };
  }, [lesson.id, step]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/60 p-3 sm:p-8" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-preview-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[min(72rem,100%)] rounded-[2rem] border border-border bg-paper-raised p-4 shadow-xl outline-none sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-muted uppercase">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              {t("eyebrow")}
            </p>
            <h2 id="student-preview-title" className="mt-1 text-lg font-semibold break-words text-ink" dir="auto">
              {t(`titles.${step}`)} · {lesson.title}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">{t(`hints.${step}`)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-paper-sunken hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {state.status === "loading" ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-ink-muted" aria-hidden="true" />
          </div>
        ) : state.status === "error" ? (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {t("error")}
          </p>
        ) : step === "content" ? (
          <PresentationViewer url={`/dashboard/studio/${projectId}/build/${lesson.id}/deck`} title={lesson.title} />
        ) : step === "quiz" ? (
          <QuizPreview quiz={state.data.quiz} />
        ) : step === "storyboard" ? (
          <LessonPlayer props={state.data.props} label={lesson.title} errorLabel={t("error")} />
        ) : (
          <video controls src={state.data.url} className="w-full rounded-xl bg-black" style={{ maxHeight: "70vh" }} />
        )}
      </div>
    </div>
  );
}
