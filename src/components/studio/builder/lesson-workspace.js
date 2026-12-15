"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  CircleHelp,
  Eye,
  Film,
  Loader2,
  Lock,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
} from "lucide-react";
import { generateLessonContentAction } from "@/app/dashboard/studio/[projectId]/lessons/actions";
import { generateLessonQuizAction } from "@/app/dashboard/studio/[projectId]/assessments/actions";
import { generateStoryboardAction } from "@/app/dashboard/studio/[projectId]/storyboard/actions";
import { requestRenderAction } from "@/app/dashboard/studio/[projectId]/video/actions";
import { generateNarrationAction } from "@/app/dashboard/studio/[projectId]/voice/actions";
import { publishProjectAction } from "@/app/dashboard/studio/[projectId]/publish/actions";
import { NotConfiguredNotice } from "@/components/studio/brief/intake-fields";
import { cx } from "@/components/courses/ui";
import { LESSON_STEPS } from "@/lib/studio/builder/logic";
import { StudentPreview } from "./student-preview";

const ICONS = { content: BookOpenText, quiz: CircleHelp, video: Film };

/**
 * One lesson, end to end. Each step unlocks the next; each can be generated with AI and then
 * opened in its full editor. When the lesson is ready it is published to the course on its own,
 * and the instructor moves on to the next lesson.
 */
export function LessonWorkspace({ projectId, course, lesson, previous, next, aiConfigured, voiceConfigured }) {
  const t = useTranslations("Studio.builder");
  const router = useRouter();
  const base = `/dashboard/studio/${projectId}`;
  const [running, setRunning] = useState(null); // step key in flight
  const [errors, setErrors] = useState({});
  const [published, setPublished] = useState(null);
  const [previewing, setPreviewing] = useState(null); // step key shown as a student sees it
  const [narrating, setNarrating] = useState(false); // recording the voice-over before a render

  const editors = {
    content: `${base}/lessons/${lesson.id}`,
    quiz: `${base}/assessments`,
  };

  // Not wrapped in startTransition: React 19 holds state updates made inside an async transition
  // until the whole action settles, so the spinner and "recording the voice-over" text would only
  // appear after the (long) voice + render request finished, and the button stayed clickable.
  const run = async (step) => {
    // Planning the scenes belongs to the video step: report its errors there.
    const slot = step === "storyboard" ? "video" : step;
    setRunning(step);
    setErrors((e) => ({ ...e, [slot]: null }));
    let res;
    try {
      if (step === "content") res = await generateLessonContentAction(lesson.id, "");
      else if (step === "quiz") res = await generateLessonQuizAction(lesson.id);
      else if (step === "storyboard") res = await generateStoryboardAction(lesson.id);
      else if (step === "video") {
        // Voice-over first (scenes whose script did not change are skipped), then the video
        // with sound and captions. Without the voice service the video is made silent.
        if (voiceConfigured) {
          setNarrating(true);
          const voice = await generateNarrationAction(projectId, lesson.id);
          setNarrating(false);
          if (!voice.ok && voice.detail === "no_voice") res = { ok: false, reason: "no_voice" };
          else if (!voice.ok && voice.detail === "quota_exceeded") res = { ok: false, reason: "voice_quota" };
          else if (!voice.ok && voice.reason !== "not_configured") res = voice;
          else if (voice.ok && voice.failed > 0) res = { ok: false, reason: "voice_partial" };
        }
        if (!res) res = await requestRenderAction(lesson.id);
      }
      else if (step === "publish") {
        res = await publishProjectAction({
          projectId,
          includeVideos: true,
          includeText: true,
          includeQuizzes: true,
          includeFinalExam: true,
          publishQuizzes: true,
        });
        if (res.ok) setPublished(res.summary);
      }
    } catch {
      res = { ok: false, reason: "unknown" };
    }
    if (!res?.ok) setErrors((e) => ({ ...e, [slot]: res?.detail === "busy" ? "busy" : (res?.reason ?? "unknown") }));
    setRunning(null);
    router.refresh();
  };

  const complete = lesson.next === null;
  const canPublish = lesson.steps.content === "done";
  const Prev = ArrowLeft;
  const Next = ArrowRight;

  return (
    <div className="space-y-6">
      {previewing ? (
        <StudentPreview projectId={projectId} lesson={lesson} step={previewing} onClose={() => setPreviewing(null)} />
      ) : null}
      {!aiConfigured ? <NotConfiguredNotice /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={base} className="inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink">
          <Prev className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("workspace.back")}
        </Link>
        <div className="flex gap-2">
          {previous ? (
            <Link
              href={`${base}/build/${previous.id}`}
              className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm text-ink-soft hover:bg-paper-sunken"
            >
              <Prev className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              {t("workspace.previous")}
            </Link>
          ) : null}
          {next ? (
            <Link
              href={`${base}/build/${next.id}`}
              className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm text-ink-soft hover:bg-paper-sunken"
            >
              {t("workspace.next")}
              <Next className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>

      <section className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8">
        <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
          {t("workspace.eyebrow", { number: lesson.number })}
          {lesson.moduleTitle ? <span dir="auto"> · {lesson.moduleTitle}</span> : null}
        </p>
        <h2 className="mt-1 font-display text-3xl leading-tight break-words text-ink" dir="auto">
          {lesson.title}
        </h2>
        {lesson.summary ? (
          <p className="mt-3 max-w-3xl text-sm leading-relaxed whitespace-pre-line text-ink-soft" dir="auto">
            {lesson.summary}
          </p>
        ) : null}
      </section>

      <ol className="space-y-3">
        {LESSON_STEPS.map((step, i) => {
          const state = lesson.steps[step];
          const Icon = ICONS[step];
          const isVideo = step === "video";
          // The video step runs two actions: "storyboard" (plan the scenes) and "video" (make the file).
          const mine = running === step || (isVideo && running === "storyboard");
          const busy = mine || state === "working";
          const locked = state === "locked";
          const done = state === "done";
          const current = lesson.next === step;
          const planning = isVideo && lesson.videoPhase === "plan";
          const action = planning ? "storyboard" : step;
          // Rendering runs in the background worker; everything else is AI generation.
          const canRun = (a) => !locked && !busy && running === null && (a === "video" || aiConfigured);
          const hint = locked
            ? t(`steps.${step}.locked`)
            : isVideo
              ? t(
                  done
                    ? "steps.video.hintDone"
                    : planning
                      ? "steps.video.hintPlan"
                      : voiceConfigured
                        ? "steps.video.hintRenderVoice"
                        : "steps.video.hintRender",
                )
              : t(`steps.${step}.hint`);
          const primaryLabel = isVideo
            ? planning
              ? t("steps.video.plan")
              : done
                ? t("steps.video.redo")
                : t("steps.video.run")
            : done
              ? t(`steps.${step}.redo`)
              : t(`steps.${step}.run`);
          const ghost =
            "inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-50";
          const previewBtn =
            "inline-flex h-10 items-center gap-2 rounded-full border border-primary/30 bg-primary-soft px-4 text-sm font-semibold text-primary hover:opacity-90";
          return (
            <li
              key={step}
              className={cx(
                "shadow-soft rounded-[1.5rem] border bg-paper-raised p-5",
                current ? "border-ink/40" : "border-border",
                locked && "opacity-60",
              )}
            >
              <div className="flex flex-wrap items-start gap-4">
                <span
                  className={cx(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    done ? "bg-success/10 text-success" : "bg-paper-sunken text-ink-soft",
                  )}
                >
                  {done ? (
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  ) : locked ? (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-ink-muted">
                    {t("workspace.step", { n: i + 1, total: LESSON_STEPS.length })} · {t(`state.${state}`)}
                    {isVideo && !locked && !done
                      ? ` · ${t(planning ? "steps.video.phasePlan" : "steps.video.phaseRender")}`
                      : ""}
                  </p>
                  <h3 className="mt-0.5 text-base font-semibold text-ink">{t(`steps.${step}.name`)}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{hint}</p>
                  {busy ? (
                    <p className="mt-2 text-xs text-ink-muted">
                      {isVideo && !planning && running !== "storyboard"
                        ? narrating
                          ? t("workspace.narrating")
                          : t("workspace.rendering")
                        : t("workspace.keepOpen")}
                    </p>
                  ) : null}
                  {errors[step] ? (
                    <p role="alert" className="mt-2 text-sm text-danger">
                      {t(`errors.${errors[step]}`)}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {busy ? (
                    <span className="inline-flex h-10 items-center gap-2 px-2 text-sm text-ink-muted">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {t("workspace.working")}
                    </span>
                  ) : !locked ? (
                    <button
                      type="button"
                      onClick={() => run(action)}
                      disabled={!canRun(action)}
                      className={cx(
                        "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50",
                        done ? "border border-border text-ink hover:bg-paper-sunken" : "btn-dark hover:opacity-90",
                      )}
                    >
                      {done ? (
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      )}
                      {primaryLabel}
                    </button>
                  ) : null}
                  {done ? (
                    <button type="button" onClick={() => setPreviewing(step)} className={previewBtn}>
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      {t("preview.open")}
                    </button>
                  ) : null}
                  {isVideo && lesson.scenesReady ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreviewing("storyboard")}
                        className={done ? ghost : previewBtn}
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        {t("steps.video.previewScenes")}
                      </button>
                      <Link href={`${base}/storyboard/${lesson.id}`} className={ghost}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        {t("steps.video.editScenes")}
                      </Link>
                      <Link href={`${base}/voice`} className={ghost}>
                        <Mic className="h-4 w-4" aria-hidden="true" />
                        {t("steps.video.voiceSettings")}
                      </Link>
                      <button
                        type="button"
                        onClick={() => run("storyboard")}
                        disabled={!canRun("storyboard")}
                        className={ghost}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        {t("steps.video.replan")}
                      </button>
                    </>
                  ) : null}
                  {!isVideo && !locked ? (
                    <Link href={editors[step]} className={ghost}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      {t(`steps.${step}.open`)}
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <section className="shadow-soft rounded-[2rem] border border-border bg-paper-raised p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-display text-2xl text-ink">{t("workspace.publishTitle")}</h3>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
              {course
                ? t("workspace.publishBody", { course: course.title })
                : t("workspace.publishBodyNew")}
            </p>
            {!complete && canPublish ? (
              <p className="mt-2 text-xs text-ink-muted">{t("workspace.publishPartial")}</p>
            ) : null}
            {published ? (
              <p className="mt-2 text-sm font-semibold text-success">
                {t("workspace.published", {
                  materials: published.materials.created + published.materials.updated,
                  quizzes: published.quizzes.created + published.quizzes.updated,
                })}
              </p>
            ) : lesson.hasPublished ? (
              <p className="mt-2 text-xs font-semibold text-success">{t("workspace.alreadyPublished")}</p>
            ) : null}
            {errors.publish ? (
              <p role="alert" className="mt-2 text-sm text-danger">
                {t(`errors.${errors.publish}`)}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => run("publish")}
            disabled={!canPublish || running !== null}
            className="inline-flex h-11 items-center gap-2 rounded-full btn-dark px-5 text-sm font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running === "publish" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Rocket className="h-4 w-4" aria-hidden="true" />
            )}
            {lesson.hasPublished ? t("workspace.republish") : t("workspace.publish")}
          </button>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-5">
          {next ? (
            <Link
              href={`${base}/build/${next.id}`}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-sunken"
            >
              {t("workspace.nextLesson")}
              <Next className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              href={base}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-ink hover:bg-paper-sunken"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("workspace.addNext")}
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
