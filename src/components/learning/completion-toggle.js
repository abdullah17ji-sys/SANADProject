"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { materialCompletionAction } from "@/app/dashboard/explore/actions";
import { cx } from "@/components/courses/ui";

const KNOWN_ERRORS = ["not_enrolled", "not_found", "unauthenticated"];

/**
 * "Mark as done" for one material. The server recomputes the course percentage.
 * `compact` hides the label on small screens (used in the course page's material list).
 */
export function CompletionToggle({ courseId, material, compact = false }) {
  const t = useTranslations("Learning");
  const [state, formAction, pending] = useActionState(
    materialCompletionAction,
    {},
  );
  const done = material.completed;
  const Icon = pending ? Loader2 : done ? CheckCircle2 : Circle;
  const label = t(done ? "course.done" : "course.markDone");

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
          "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border-2 px-3 text-base font-bold transition-colors disabled:opacity-60",
          compact ? "sm:px-5" : "px-5",
          done
            ? "border-transparent bg-primary-soft text-primary hover:brightness-95"
            : "border-border-strong text-ink hover:bg-paper-sunken",
        )}
      >
        <Icon
          className={cx("h-5 w-5", pending && "animate-spin")}
          aria-hidden="true"
        />
        {compact ? <span className="hidden sm:inline">{label}</span> : label}
      </button>
      {state?.error ? (
        <p role="alert" className="basis-full text-sm text-danger">
          {t(
            "errors." +
              (KNOWN_ERRORS.includes(state.error) ? state.error : "unknown"),
          )}
        </p>
      ) : null}
    </form>
  );
}
