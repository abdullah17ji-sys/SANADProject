"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  CalendarPlus,
  Clock,
  Loader2,
  Radio,
  Users,
  Video,
} from "lucide-react";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  input,
  label,
} from "@/components/courses/ui";
import { PhaseBadge, SessionTimeRange } from "@/components/live/session-bits";
import { useLiveCall } from "@/components/live/live-call-provider";
import { cancelSessionAction, saveSessionAction } from "./actions";

const SAVE_ERRORS = new Set([
  "invalid",
  "past_date",
  "end_before_start",
  "bad_length",
  "not_editable",
  "archived",
  "forbidden",
]);

export function InstructorLiveView({ courseId, state }) {
  const t = useTranslations("Live");
  const [editing, setEditing] = useState(null); // null | "new" | session

  const live = state.sessions.filter((s) => s.phase === "live");
  const upcoming = state.sessions.filter(
    (s) => s.phase === "upcoming" || s.phase === "open",
  );
  const past = state.sessions
    .filter((s) => ["ended", "missed", "cancelled"].includes(s.phase))
    .reverse();

  return (
    <div className="space-y-6">
      {!state.configured ? (
        <p className="flex items-start gap-2 rounded-xl border border-warm-200 bg-warm-50 px-4 py-3 text-sm text-warm-900">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {t("notConfigured")}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">
            {t("instructor.title")}
          </h2>
          <p className="text-sm text-ink-soft">{t("instructor.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/dashboard/courses/${courseId}/live/attendance`}
            className={btnSecondary}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            {t("instructor.attendance")}
          </Link>
          {editing === null ? (
            <button
              type="button"
              onClick={() => setEditing("new")}
              className={btnPrimary}
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {t("instructor.schedule")}
            </button>
          ) : null}
        </div>
      </div>

      {editing !== null ? (
        <SessionForm
          key={editing === "new" ? "new" : editing.id}
          courseId={courseId}
          session={editing === "new" ? null : editing}
          onDone={() => setEditing(null)}
        />
      ) : null}

      {live.length ? (
        <Group title={t("instructor.liveNow")}>
          {live.map((s) => (
            <SessionRow
              key={s.id}
              courseId={courseId}
              session={s}
              onEdit={setEditing}
            />
          ))}
        </Group>
      ) : null}

      <Group title={t("instructor.upcoming")}>
        {upcoming.length ? (
          upcoming.map((s) => (
            <SessionRow
              key={s.id}
              courseId={courseId}
              session={s}
              onEdit={setEditing}
            />
          ))
        ) : (
          <p className="px-4 py-6 text-center text-sm text-ink-muted">
            {t("instructor.noneUpcoming")}
          </p>
        )}
      </Group>

      {past.length ? (
        <Group title={t("instructor.past")}>
          {past.map((s) => (
            <SessionRow
              key={s.id}
              courseId={courseId}
              session={s}
              onEdit={setEditing}
            />
          ))}
        </Group>
      ) : null}
    </div>
  );
}

function Group({ title, children }) {
  return (
    <section className={cx(card, "p-0 sm:p-0")}>
      <h3 className="border-b border-border px-5 py-3 text-sm font-semibold text-ink">
        {title}
      </h3>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

/** FR35 / FR66: where this session's recording is (nothing when it wasn't recorded). */
function RecordingStatus({ courseId, session }) {
  const t = useTranslations("Live");
  const status = session.recording?.status ?? "none";
  if (status === "none") return null;
  if (status === "recording" && session.phase === "live")
    return (
      <p className="mt-1 text-[12px] font-medium text-danger">
        {t("recording.recording")}
      </p>
    );
  if (status === "ready")
    return (
      <p className="mt-1 text-[12px] text-ink-soft">
        {t("recording.ready")}{" "}
        <Link
          href={`/dashboard/courses/${courseId}/materials`}
          className="font-medium text-primary underline-offset-2 hover:underline"
        >
          {t("recording.openMaterials")}
        </Link>
      </p>
    );
  return (
    <p
      className={cx(
        "mt-1 text-[12px]",
        status === "failed" ? "text-danger" : "text-ink-muted",
      )}
    >
      {t(status === "failed" ? "recording.failed" : "recording.processing")}
    </p>
  );
}

function SessionRow({ courseId, session, onEdit }) {
  const t = useTranslations("Live");
  const locale = useLocale();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  const canStart = session.phase === "open" || session.phase === "live";
  const live = useLiveCall();
  const inThisCall = live?.call?.session.id === session.id;
  const editable = session.status === "scheduled";

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-sunken text-ink-soft">
          {session.phase === "live" ? (
            <Radio className="h-4 w-4 text-danger" aria-hidden="true" />
          ) : (
            <Video className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-ink">
              <span dir="auto">{session.title}</span>
            </p>
            <PhaseBadge phase={session.phase} />
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <SessionTimeRange
                start={session.scheduledDate}
                minutes={session.durationMinutes}
                locale={locale}
              />
            </span>
          </p>
          {session.description ? (
            <p className="mt-1 line-clamp-2 text-[13px] text-ink-soft">
              <span dir="auto">{session.description}</span>
            </p>
          ) : null}
          <RecordingStatus courseId={courseId} session={session} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canStart && inThisCall ? (
            <button type="button" onClick={live.expand} className={btnPrimary}>
              {t("call.expand")}
            </button>
          ) : canStart ? (
            <Link href={`/dashboard/live/${session.id}`} className={btnPrimary}>
              {session.phase === "live"
                ? t("instructor.rejoin")
                : t("instructor.start")}
            </Link>
          ) : null}
          {editable ? (
            <>
              <button
                type="button"
                onClick={() => onEdit(session)}
                className={btnSecondary}
              >
                {t("instructor.edit")}
              </button>
              {confirm ? null : (
                <button
                  type="button"
                  onClick={() => setConfirm(true)}
                  className="inline-flex h-10 items-center rounded-xl px-3 text-sm text-danger hover:bg-danger/5"
                >
                  {t("instructor.cancel")}
                </button>
              )}
            </>
          ) : null}
        </div>
      </div>

      {confirm ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-danger/30 bg-danger/5 px-3 py-2.5">
          <p className="flex-1 text-[13px] text-ink">
            {t("instructor.cancelConfirm")}
          </p>
          <button
            type="button"
            disabled={pending}
            autoFocus
            onClick={() =>
              start(async () => {
                const r = await cancelSessionAction(courseId, session.id);
                if (r?.error) setError(r.error);
                else setConfirm(false);
              })
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-3 text-[13px] font-semibold text-danger-foreground disabled:opacity-50"
          >
            {pending ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : null}
            {t("instructor.cancelYes")}
          </button>
          <button
            type="button"
            onClick={() => setConfirm(false)}
            className="h-8 rounded-lg px-3 text-[13px] text-ink-soft hover:bg-paper-sunken"
          >
            {t("instructor.keep")}
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-[12px] text-danger">
          {t(`instructor.errors.${SAVE_ERRORS.has(error) ? error : "unknown"}`)}
        </p>
      ) : null}
    </li>
  );
}

function pad(n) {
  return String(n).padStart(2, "0");
}

/** Local date and time parts of an ISO instant, for the form fields. */
function localParts(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 3600_000);
  if (!iso) d.setMinutes(0, 0, 0);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function addHour(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${pad(Math.min(23, h + 1))}:${pad(m)}`;
}

function SessionForm({ courseId, session, onDone }) {
  const t = useTranslations("Live");
  const [state, formAction, pending] = useActionState(saveSessionAction, {});
  const [initial] = useState(() => {
    const start = localParts(session?.scheduledDate);
    const endIso = session
      ? new Date(
          Date.parse(session.scheduledDate) + session.durationMinutes * 60_000,
        ).toISOString()
      : null;
    const end = endIso ? localParts(endIso) : { time: addHour(start.time) };
    return { date: start.date, start: start.time, end: end.time };
  });
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.start);
  const [endTime, setEndTime] = useState(initial.end);

  useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);

  // The instructor types local times; the server stores instants.
  const toIso = (hhmm) => {
    const d = new Date(`${date}T${hhmm}`);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString();
  };
  const iso = toIso(time);
  const endIso = toIso(endTime);
  const length =
    iso && endIso
      ? Math.round((Date.parse(endIso) - Date.parse(iso)) / 60_000)
      : 0;

  return (
    <form action={formAction} className={cx(card, "space-y-5")}>
      <input type="hidden" name="courseId" value={courseId} />
      {session ? (
        <input type="hidden" name="sessionId" value={session.id} />
      ) : null}
      <input type="hidden" name="startsAt" value={iso} />
      <input type="hidden" name="endsAt" value={endIso} />

      <h3 className="text-base font-semibold text-ink">
        {session ? t("form.editTitle") : t("form.newTitle")}
      </h3>

      <div>
        <label htmlFor="live-title" className={label}>
          {t("form.title")}
        </label>
        <input
          id="live-title"
          name="title"
          required
          maxLength={200}
          defaultValue={session?.title ?? ""}
          className={cx(input, "h-11")}
        />
      </div>

      <div>
        <label htmlFor="live-description" className={label}>
          {t("form.description")}
        </label>
        <textarea
          id="live-description"
          name="description"
          rows={3}
          maxLength={2000}
          defaultValue={session?.description ?? ""}
          className={cx(input, "py-2.5")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="live-date" className={label}>
            {t("form.date")}
          </label>
          <input
            id="live-date"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={cx(input, "h-11")}
          />
        </div>
        <div>
          <label htmlFor="live-time" className={label}>
            {t("form.time")}
          </label>
          <input
            id="live-time"
            type="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={cx(input, "h-11")}
          />
        </div>
        <div>
          <label htmlFor="live-end" className={label}>
            {t("form.endTime")}
          </label>
          <input
            id="live-end"
            type="time"
            required
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            aria-describedby="live-length"
            className={cx(input, "h-11")}
          />
        </div>
      </div>

      <p
        id="live-length"
        className={cx(
          "-mt-2 text-[13px]",
          length > 0 ? "text-ink-muted" : "text-danger",
        )}
        aria-live="polite"
      >
        {length > 0
          ? t("form.length", { count: length })
          : t("instructor.errors.end_before_start")}
      </p>

      {state?.error ? (
        <p role="alert" className="text-sm text-danger">
          {t(
            `instructor.errors.${SAVE_ERRORS.has(state.error) ? state.error : "unknown"}`,
          )}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || !iso || length <= 0}
          className={btnPrimary}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {session ? t("form.save") : t("form.create")}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={pending}
          className={btnSecondary}
        >
          {t("form.cancel")}
        </button>
      </div>
      <p className="text-[12px] text-ink-muted">{t("form.notifyNote")}</p>
    </form>
  );
}
