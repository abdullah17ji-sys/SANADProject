"use client";

import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Loader2, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { btnSecondary, cx } from "@/components/courses/ui";
import { useLiveCall } from "@/components/live/live-call-provider";
import { joinSessionAction } from "../actions";

const KNOWN = new Set([
  "not_configured",
  "too_early",
  "not_started",
  "ended",
  "cancelled",
  "missed",
  "academy_limit",
  "archived",
  "forbidden",
  "not_found",
  "provider_error",
]);

/**
 * The lobby of a live session. Joining hands the connection to the dashboard-wide
 * LiveCallProvider, which shows the meeting full screen and can minimize it to a floating
 * player while the participant keeps browsing.
 */
export function LiveRoom({ session, backHref }) {
  const t = useTranslations("Live");
  const live = useLiveCall();
  const [mic, setMic] = useState(false);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState(null);
  const [joining, startJoin] = useTransition();
  const inThisCall = live.call?.session.id === session.id;

  const join = useCallback(() => {
    setError(null);
    startJoin(async () => {
      const result = await joinSessionAction(session.id);
      if (result.error) {
        setError(KNOWN.has(result.error) ? result.error : "provider_error");
        return;
      }
      live.start({
        conn: result,
        session: {
          id: session.id,
          title: session.title,
          courseTitle: session.courseTitle,
          endsAt: session.endsAt,
        },
        backHref,
        audio: mic,
        video: camera,
      });
    });
  }, [session, backHref, mic, camera, live]);

  const otherCall = live.call && !inThisCall;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12 text-center">
      <p className="text-[13px] text-ink-muted">{session.courseTitle}</p>
      <h1
        dir="auto"
        className="mt-1 font-display text-4xl leading-tight text-ink"
      >
        {session.title}
      </h1>

      {inThisCall ? (
        <div className="mt-6 flex flex-col items-center gap-3">
          <p className="max-w-sm text-sm text-ink-soft">{t("room.inCall")}</p>
          <button
            type="button"
            onClick={live.expand}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            {t("call.expand")}
          </button>
        </div>
      ) : (
        <>
          <p className="mx-auto mt-3 max-w-sm text-sm text-ink-soft">
            {t("room.lobby")}
          </p>

          <fieldset className="mx-auto mt-6 flex gap-2">
            <legend className="sr-only">{t("room.devices")}</legend>
            <DeviceChoice
              on={mic}
              onChange={setMic}
              labelOn={t("room.micOn")}
              labelOff={t("room.micOff")}
              IconOn={Mic}
              IconOff={MicOff}
            />
            <DeviceChoice
              on={camera}
              onChange={setCamera}
              labelOn={t("room.cameraOn")}
              labelOff={t("room.cameraOff")}
              IconOn={Video}
              IconOff={VideoOff}
            />
          </fieldset>

          {otherCall ? (
            <p className="mx-auto mt-4 max-w-sm text-[13px] text-warm-800">
              {t("room.otherCall")}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="mx-auto mt-6 max-w-md rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
            >
              {t(`room.errors.${error}`)}
            </p>
          ) : null}

          <div className="mt-8 flex justify-center gap-2">
            <Link href={backHref} className={btnSecondary}>
              {t("room.back")}
            </Link>
            <button
              type="button"
              onClick={join}
              disabled={joining || Boolean(otherCall)}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {joining ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {t("room.join")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DeviceChoice({ on, onChange, labelOn, labelOff, IconOn, IconOff }) {
  const Icon = on ? IconOn : IconOff;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={cx(
        "inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors",
        on
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-paper-raised text-ink-soft hover:text-ink",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {on ? labelOn : labelOff}
    </button>
  );
}
