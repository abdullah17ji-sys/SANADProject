"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AudioTrack,
  ConnectionQualityIndicator,
  FocusToggle,
  ParticipantName,
  ParticipantPlaceholder,
  ParticipantTile,
  ScreenShareIcon,
  TrackMutedIndicator,
  TrackToggle,
  VideoTrack,
  isTrackReference,
  useChat,
  useConnectionState,
  useLocalParticipant,
  useLocalParticipantPermissions,
  useParticipants,
  useSpeakingParticipants,
  useTracks,
} from "@livekit/components-react";
import { ConnectionState, Track } from "livekit-client";
import {
  Clock,
  Loader2,
  Lock,
  Maximize,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize,
  Minus,
  MonitorUp,
  PhoneOff,
  Send,
  UserX,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { cx } from "@/components/courses/ui";
import { useLiveCall } from "@/components/live/live-call-provider";
import {
  endSessionAction,
  liveAttendanceAction,
  moderateAction,
  startRecordingAction,
  stopRecordingAction,
  studentAllowAction,
} from "@/app/dashboard/live/actions";

const HOST_ERRORS = new Set([
  "no_microphone",
  "no_camera",
  "not_live",
  "provider_error",
]);
// LiveKit's numeric TrackSource values, as found in a participant's canPublishSources.
const SOURCE_NUMBER = { microphone: 2, camera: 1, screen_share: 3 };
// A live session closes this long after its end time (lib/live/sessions.js).
const OVERRUN_MS = 15 * 60_000;
const WARN_BEFORE_END_MS = 5 * 60_000;

/* Small shared bits ------------------------------------------------------- */

function useElapsed(since) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

/** Ticks every `ms` and returns the current time (kept out of render for purity). */
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function useFullscreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = (el) => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else el?.requestFullscreen?.().catch(() => {});
  };
  return {
    on,
    toggle,
    supported:
      typeof document !== "undefined" && Boolean(document.fullscreenEnabled),
  };
}

/** FR35: the host starts and stops recording; everyone sees the REC badge via LiveKit. */
function RecordButton({ sessionId, initial }) {
  const t = useTranslations("Live");
  const [recording, setRecording] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    setBusy(true);
    setFailed(false);
    try {
      const r = recording
        ? await stopRecordingAction(sessionId)
        : await startRecordingAction(sessionId);
      if (r?.ok) setRecording(!recording);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const label = recording ? t("call.stopRecording") : t("call.startRecording");
  return (
    <>
      <span role="status" className="sr-only">
        {failed ? t("call.recordFailed") : ""}
      </span>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        title={failed ? t("call.recordFailed") : label}
        className={cx(
          "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60",
          recording
            ? "bg-red-600/90 text-white hover:bg-red-600"
            : "text-white/80 hover:bg-white/10 hover:text-white",
          failed && "ring-1 ring-red-400",
        )}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <span
            className={cx(
              "h-2.5 w-2.5 rounded-full",
              recording
                ? "animate-pulse bg-white motion-reduce:animate-none"
                : "bg-red-500",
            )}
            aria-hidden="true"
          />
        )}
        <span className="hidden sm:inline">{label}</span>
        <span className="sr-only sm:hidden">{label}</span>
      </button>
    </>
  );
}

function IconButton({
  label,
  onClick,
  children,
  className,
  active = false,
  ...rest
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        active && "bg-white/15 text-white",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Mic / camera / screen toggles with our own labels and icons. */
function MediaToggle({ source, compact = false }) {
  const t = useTranslations("Live");
  const icons = {
    [Track.Source.Microphone]: [Mic, MicOff, "mic"],
    [Track.Source.Camera]: [Video, VideoOff, "camera"],
    [Track.Source.ScreenShare]: [MonitorUp, MonitorUp, "screen"],
  };
  const [OnIcon, OffIcon, key] = icons[source];
  const permissions = useLocalParticipantPermissions();
  // The host can switch students' microphones / cameras / screen sharing off for the room.
  const blocked =
    permissions &&
    (!permissions.canPublish ||
      (permissions.canPublishSources?.length > 0 &&
        !permissions.canPublishSources.includes(SOURCE_NUMBER[source])));
  if (blocked) {
    return (
      <button
        type="button"
        disabled
        title={t("call.blockedByHost")}
        aria-label={`${t(`call.${key}`)}: ${t("call.blockedByHost")}`}
        className={cx(
          "inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-white/5 text-sm font-medium text-white/40",
          compact ? "h-9 w-9" : "h-11 w-11 lg:w-auto lg:px-4",
        )}
      >
        <Lock className="h-4 w-4" aria-hidden="true" />
        {compact ? null : (
          <span className="hidden lg:inline">{t(`call.${key}`)}</span>
        )}
      </button>
    );
  }
  return (
    <TrackToggle
      source={source}
      showIcon={false}
      className={cx(
        "lk-sanad-toggle inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        compact ? "h-9 w-9" : "h-11 w-11 lg:w-auto lg:px-4",
      )}
    >
      {/* TrackToggle sets data-lk-enabled; the CSS below swaps the icon and colours. */}
      <OnIcon className="lk-on h-4 w-4" aria-hidden="true" />
      <OffIcon className="lk-off h-4 w-4" aria-hidden="true" />
      {compact ? (
        <span className="sr-only">{t(`call.${key}`)}</span>
      ) : (
        <span className="hidden lg:inline">{t(`call.${key}`)}</span>
      )}
    </TrackToggle>
  );
}

/* Root -------------------------------------------------------------------- */

export function CallView() {
  const live = useLiveCall();
  const { call, finish } = live;
  const now = useNow(15_000);
  const end = call.session.endsAt ? Date.parse(call.session.endsAt) : null;
  const closing = useRef(false);

  // Sessions keep to their scheduled time: 15 minutes after the end time the host's app
  // closes the room for everyone (students can't join after that either).
  useEffect(() => {
    if (!call.conn.host || !end || closing.current || now < end + OVERRUN_MS)
      return;
    closing.current = true;
    endSessionAction(call.session.id).finally(() =>
      finish({ navigate: !live.minimized }),
    );
  }, [call, end, now, finish, live.minimized]);

  return live.minimized ? <MiniPlayer /> : <FullCall />;
}

/** "Ends 19:30", a countdown in the last 5 minutes, then "Over time". */
function EndChip({ endsAt }) {
  const t = useTranslations("Live");
  const locale = useLocale();
  const now = useNow(1000);
  if (!endsAt) return null;
  const end = Date.parse(endsAt);
  const left = end - now;
  const clock = new Intl.DateTimeFormat(
    locale === "ar" ? "ar-SA-u-nu-latn" : "en-GB",
    {
      hour: "2-digit",
      minute: "2-digit",
    },
  ).format(new Date(end));
  if (left > WARN_BEFORE_END_MS)
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12px]">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {t("call.endsAt", { time: clock })}
      </span>
    );
  if (left > 0) {
    const m = Math.floor(left / 60_000);
    const sec = String(Math.floor((left % 60_000) / 1000)).padStart(2, "0");
    return (
      <span
        role="status"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500 px-2.5 py-1 text-[12px] font-semibold text-black"
      >
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {t("call.endsIn", { time: `${m}:${sec}` })}
      </span>
    );
  }
  return (
    <span
      role="status"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-[12px] font-semibold"
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {t("call.overtime")}
    </span>
  );
}

/* Minimized player -------------------------------------------------------- */

function MiniPlayer() {
  const t = useTranslations("Live");
  const { call, expand, finish } = useLiveCall();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const speaking = useSpeakingParticipants();
  // Screen share first, then whoever is talking, then the first other person, then you.
  const featured =
    tracks.find((tr) => tr.source === Track.Source.ScreenShare) ??
    tracks.find(
      (tr) =>
        speaking.some((p) => p.identity === tr.participant.identity) &&
        !tr.participant.isLocal,
    ) ??
    tracks.find((tr) => !tr.participant.isLocal) ??
    tracks[0];

  return (
    <div
      className="bg-[#16181a] text-white"
      role="region"
      aria-label={t("call.miniLabel")}
    >
      <div className="relative aspect-video bg-black">
        {featured ? (
          <CallTile trackRef={featured} className="h-full w-full" />
        ) : null}
        <span className="absolute start-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold">
          <span
            className="h-1.5 w-1.5 rounded-full bg-white"
            aria-hidden="true"
          />
          {t("phase.live")}
        </span>
      </div>
      <div className="flex items-center gap-1 px-2 py-2">
        <p
          dir="auto"
          className="min-w-0 flex-1 truncate px-1 text-[13px] font-medium"
          title={call.session.title}
        >
          {call.session.title}
        </p>
        <MediaToggle source={Track.Source.Microphone} compact />
        <IconButton label={t("call.expand")} onClick={expand}>
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </IconButton>
        <IconButton
          label={t("call.leave")}
          onClick={() => finish({ navigate: false })}
          className="hover:bg-red-600"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}

/* Full meeting ------------------------------------------------------------ */

function FullCall() {
  const t = useTranslations("Live");
  const { call, minimize, finish } = useLiveCall();
  const shell = useRef(null);
  const fullscreen = useFullscreen();
  const elapsed = useElapsed(call.joinedAt);
  const participants = useParticipants();
  const state = useConnectionState();
  const [panel, setPanelState] = useState(null); // null | "chat" | "people"
  const chat = useChat();
  // Messages count as read while the chat is open; the badge shows what arrived since.
  const [seen, setSeen] = useState(0);
  const unread =
    panel === "chat" ? 0 : Math.max(0, chat.chatMessages.length - seen);
  const setPanel = (next) => {
    if (panel === "chat" || next === "chat") setSeen(chat.chatMessages.length);
    setPanelState(next);
  };
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);

  // Esc closes the side panel (the browser already uses Esc to leave full screen).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !document.fullscreenElement)
        setPanelState(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function endForAll() {
    setEnding(true);
    const r = await endSessionAction(call.session.id);
    setEnding(false);
    if (r?.ok) finish();
  }

  return (
    <div
      ref={shell}
      className="lk-sanad flex h-full w-full flex-col bg-[#101214] text-white"
    >
      {/* Top bar */}
      <header className="flex items-center gap-3 border-b border-white/10 px-3 py-2 sm:px-4">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-[12px] font-semibold">
          <span
            className="h-1.5 w-1.5 animate-pulse rounded-full bg-white motion-reduce:animate-none"
            aria-hidden="true"
          />
          {t("phase.live")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            <span dir="auto">{call.session.title}</span>
          </p>
          <p className="truncate text-[12px] text-white/60">
            <span dir="auto">{call.session.courseTitle}</span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span
              className="tabular-nums"
              aria-label={t("call.elapsed", { time: elapsed })}
            >
              {elapsed}
            </span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            {t("call.people", { count: participants.length })}
          </p>
        </div>
        <span className="hidden sm:contents">
          <EndChip endsAt={call.session.endsAt} />
        </span>
        {fullscreen.supported ? (
          <IconButton
            label={
              fullscreen.on ? t("call.exitFullscreen") : t("call.fullscreen")
            }
            onClick={() => fullscreen.toggle(shell.current)}
          >
            {fullscreen.on ? (
              <Minimize className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize className="h-4 w-4" aria-hidden="true" />
            )}
          </IconButton>
        ) : null}
        {call.conn.host && call.conn.canRecord ? (
          <RecordButton
            sessionId={call.session.id}
            initial={Boolean(call.conn.recording)}
          />
        ) : null}
        <IconButton label={t("call.minimize")} onClick={minimize}>
          <Minus className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </header>

      {state === ConnectionState.Reconnecting ? (
        <p
          role="status"
          className="flex items-center justify-center gap-2 bg-amber-500/90 px-3 py-1.5 text-[13px] font-medium text-black"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {t("call.reconnecting")}
        </p>
      ) : null}

      {/* The side panel docks beside the video on wide screens, and covers it below that. */}
      <div className="relative flex min-h-0 flex-1">
        <Stage />
        {panel ? (
          <SidePanel
            tab={panel}
            onTab={setPanel}
            onClose={() => setPanel(null)}
            chat={chat}
            host={call.conn.host}
            sessionId={call.session.id}
          />
        ) : null}
      </div>

      {/* Controls */}
      <footer className="relative flex items-center justify-center gap-1.5 border-t border-white/10 px-2 py-3 sm:gap-2 sm:px-3">
        <MediaToggle source={Track.Source.Microphone} />
        <MediaToggle source={Track.Source.Camera} />
        <span className="hidden sm:contents">
          <MediaToggle source={Track.Source.ScreenShare} />
        </span>
        <span
          className="mx-1 hidden h-6 w-px bg-white/15 lg:block"
          aria-hidden="true"
        />
        <button
          type="button"
          aria-pressed={panel === "chat"}
          onClick={() => setPanel(panel === "chat" ? null : "chat")}
          aria-label={t("call.chat")}
          className={cx(
            "relative inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10 lg:px-4",
            panel === "chat" ? "bg-white/15" : "bg-white/5",
          )}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span className="hidden lg:inline">{t("call.chat")}</span>
          {unread ? (
            <span className="absolute -end-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold tabular-nums">
              {unread}
              <span className="sr-only"> {t("call.unread")}</span>
            </span>
          ) : null}
        </button>
        <button
          type="button"
          aria-pressed={panel === "people"}
          onClick={() => setPanel(panel === "people" ? null : "people")}
          aria-label={t("call.peopleTab")}
          className={cx(
            "inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10 lg:px-4",
            panel === "people" ? "bg-white/15" : "bg-white/5",
          )}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span className="hidden lg:inline">{t("call.peopleTab")}</span>
          <span className="text-white/60 tabular-nums">
            {participants.length}
          </span>
        </button>
        <span
          className="mx-1 hidden h-6 w-px bg-white/15 lg:block"
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => finish()}
          aria-label={t("call.leave")}
          className="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-white/10 px-3 text-sm font-semibold hover:bg-white/20 lg:px-4"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t("call.leave")}</span>
        </button>
        {call.conn.host ? (
          <button
            type="button"
            onClick={() => setConfirmEnd(true)}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-red-600 px-3 text-sm font-semibold hover:bg-red-500 lg:px-4"
          >
            {t("host.end")}
          </button>
        ) : null}

        {confirmEnd ? (
          <div
            role="alertdialog"
            aria-labelledby="end-title"
            className="absolute bottom-full mb-3 w-[min(22rem,calc(100%-1.5rem))] rounded-xl bg-[#1d2023] p-4 shadow-2xl ring-1 ring-white/10"
          >
            <p id="end-title" className="text-sm font-semibold">
              {t("host.endConfirm")}
            </p>
            <p className="mt-1 text-[13px] text-white/60">
              {t("host.endHint")}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                autoFocus
                disabled={ending}
                onClick={endForAll}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-[13px] font-semibold hover:bg-red-500 disabled:opacity-50"
              >
                {ending ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {t("host.endForAll")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmEnd(false)}
                className="h-9 rounded-lg px-3 text-[13px] text-white/80 hover:bg-white/10"
              >
                {t("host.cancel")}
              </button>
            </div>
          </div>
        ) : null}
      </footer>
    </div>
  );
}

/** Grid of cameras, or a large shared screen with everyone in a strip beside it. */
function Stage() {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const screen = tracks.find((tr) => tr.source === Track.Source.ScreenShare);
  const cameras = tracks.filter((tr) => tr.source === Track.Source.Camera);
  const key = (tr) => `${tr.participant.identity}-${tr.source}`;

  if (screen) {
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-2 lg:flex-row">
        <div className="min-h-0 min-w-0 flex-1">
          <CallTile trackRef={screen} className="h-full w-full" />
        </div>
        <div className="flex shrink-0 gap-2 overflow-auto lg:w-56 lg:flex-col">
          {cameras.map((tr) => (
            <div key={key(tr)} className="aspect-video w-40 shrink-0 lg:w-full">
              <CallTile trackRef={tr} className="h-full w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const n = cameras.length;
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
  return (
    <div
      className="grid min-w-0 flex-1 auto-rows-fr gap-2 overflow-auto p-2"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {cameras.map((tr) => (
        <div key={key(tr)} className="min-h-40">
          <CallTile trackRef={tr} className="h-full w-full" />
        </div>
      ))}
    </div>
  );
}

/** The role the server put in the participant's token metadata. */
function isHostParticipant(participant) {
  try {
    return JSON.parse(participant?.metadata || "{}").role === "host";
  } catch {
    return false;
  }
}

/** " (Host)" after the host's name, wherever names are shown. */
function HostTag({ participant }) {
  const t = useTranslations("Live");
  return isHostParticipant(participant) ? <> ({t("call.hostTag")})</> : null;
}

/** LiveKit's default tile, with the host's name tagged. */
function CallTile({ trackRef, className }) {
  const p = trackRef.participant;
  const video =
    trackRef.publication?.kind === "video" ||
    trackRef.source === Track.Source.Camera ||
    trackRef.source === Track.Source.ScreenShare;
  return (
    <ParticipantTile trackRef={trackRef} className={className}>
      {isTrackReference(trackRef) ? (
        video ? (
          <VideoTrack trackRef={trackRef} />
        ) : (
          <AudioTrack trackRef={trackRef} />
        )
      ) : null}
      <div className="lk-participant-placeholder">
        <ParticipantPlaceholder />
      </div>
      <div className="lk-participant-metadata">
        <div className="lk-participant-metadata-item">
          {trackRef.source === Track.Source.Camera ? (
            <>
              <TrackMutedIndicator
                trackRef={{ participant: p, source: Track.Source.Microphone }}
                show="muted"
              />
              <ParticipantName>
                <HostTag participant={p} />
              </ParticipantName>
            </>
          ) : (
            <>
              <ScreenShareIcon style={{ marginRight: "0.25rem" }} />
              <ParticipantName>&apos;s screen</ParticipantName>
            </>
          )}
        </div>
        <ConnectionQualityIndicator className="lk-participant-metadata-item" />
      </div>
      <FocusToggle trackRef={trackRef} />
    </ParticipantTile>
  );
}

/* Side panel: chat + people ----------------------------------------------- */

function SidePanel({ tab, onTab, onClose, chat, host, sessionId }) {
  const t = useTranslations("Live");
  return (
    <aside
      className="absolute inset-0 z-10 flex flex-col border-white/10 bg-[#16181a] lg:static lg:w-80 lg:shrink-0 lg:border-s"
      aria-label={t(tab === "chat" ? "call.chat" : "call.peopleTab")}
    >
      <div
        className="flex items-center gap-1 border-b border-white/10 px-2 py-2"
        role="tablist"
      >
        {["chat", "people"].map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => onTab(k)}
            className={cx(
              "h-8 rounded-md px-3 text-[13px] font-medium",
              tab === k
                ? "bg-white/15 text-white"
                : "text-white/60 hover:text-white",
            )}
          >
            {t(k === "chat" ? "call.chat" : "call.peopleTab")}
          </button>
        ))}
        <IconButton
          label={t("call.closePanel")}
          onClick={onClose}
          className="ms-auto"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </div>
      {tab === "chat" ? (
        <ChatPanel chat={chat} />
      ) : (
        <PeoplePanel host={host} sessionId={sessionId} />
      )}
    </aside>
  );
}

function ChatPanel({ chat }) {
  const t = useTranslations("Live");
  const locale = useLocale();
  const { localParticipant } = useLocalParticipant();
  const [text, setText] = useState("");
  const end = useRef(null);
  const timeFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [chat.chatMessages.length]);

  async function submit(e) {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    setText("");
    await chat.send(message);
  }

  return (
    <>
      <ol className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {chat.chatMessages.length === 0 ? (
          <li className="pt-6 text-center text-[13px] text-white/50">
            {t("call.chatEmpty")}
          </li>
        ) : null}
        {chat.chatMessages.map((m) => {
          const mine = m.from?.identity === localParticipant.identity;
          return (
            <li
              key={m.id ?? m.timestamp}
              className={cx(
                "flex flex-col",
                mine ? "items-end" : "items-start",
              )}
            >
              <span className="mb-0.5 flex items-baseline gap-2 text-[11px] text-white/50">
                <span dir="auto" className="font-medium text-white/80">
                  {mine ? t("call.you") : m.from?.name || m.from?.identity}
                  {mine ? null : <HostTag participant={m.from} />}
                </span>
                <time>{timeFmt.format(new Date(m.timestamp))}</time>
              </span>
              <p
                dir="auto"
                className={cx(
                  "max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-line",
                  mine
                    ? "rounded-ee-md bg-primary text-primary-foreground"
                    : "rounded-es-md bg-white/10",
                )}
              >
                {m.message}
              </p>
            </li>
          );
        })}
        <li ref={end} aria-hidden="true" />
      </ol>
      <form
        onSubmit={submit}
        className="flex items-center gap-2 border-t border-white/10 p-2"
      >
        <label htmlFor="call-chat" className="sr-only">
          {t("call.message")}
        </label>
        <input
          id="call-chat"
          dir="auto"
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("call.messagePlaceholder")}
          className="h-10 min-w-0 flex-1 rounded-lg bg-white/10 px-3 text-sm text-white outline-none placeholder:text-white/40 focus:bg-white/15"
        />
        <button
          type="submit"
          disabled={!text.trim() || chat.isSending}
          aria-label={t("call.send")}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40"
        >
          <Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </button>
      </form>
    </>
  );
}

function PeoplePanel({ host, sessionId }) {
  const t = useTranslations("Live");
  const [view, setView] = useState("room"); // room | attendance
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {host ? <HostSwitches sessionId={sessionId} /> : null}
      {host ? (
        <div className="flex gap-1 px-3 pt-3" role="tablist">
          {["room", "attendance"].map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={view === k}
              onClick={() => setView(k)}
              className={cx(
                "h-7 rounded-md px-2.5 text-[12px] font-medium",
                view === k
                  ? "bg-white/15 text-white"
                  : "text-white/60 hover:text-white",
              )}
            >
              {t(`call.view.${k}`)}
            </button>
          ))}
        </div>
      ) : null}
      {view === "room" ? (
        <InRoomList host={host} sessionId={sessionId} />
      ) : (
        <AttendanceList sessionId={sessionId} />
      )}
    </div>
  );
}

/** Room-wide switches (what students may use) and one-click "everyone" actions. */
function HostSwitches({ sessionId }) {
  const t = useTranslations("Live");
  const { call } = useLiveCall();
  const [allow, setAllow] = useState(
    call.conn.allow ?? { talk: true, video: true, share: false },
  );
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  async function toggle(key) {
    const next = { ...allow, [key]: !allow[key] };
    setAllow(next);
    setBusy(key);
    setMessage(null);
    const r = await studentAllowAction({ sessionId, allow: next });
    setBusy(null);
    if (r?.error) {
      setAllow(allow);
      setMessage(t("host.errors.provider_error"));
    }
  }

  async function everyone(action) {
    setBusy(action);
    setMessage(null);
    const r = await moderateAction({ sessionId, action });
    setBusy(null);
    setMessage(
      r?.error ? t("host.errors.provider_error") : t(`host.done.${action}`),
    );
  }

  return (
    <section
      className="border-b border-white/10 px-3 py-3"
      aria-labelledby="host-switches"
    >
      <p id="host-switches" className="text-[12px] font-medium text-white/60">
        {t("host.studentsMay")}
      </p>
      <ul className="mt-2 space-y-1">
        {[
          ["talk", Mic, "host.allowTalk"],
          ["video", Video, "host.allowVideo"],
          ["share", MonitorUp, "host.allowShare"],
        ].map(([key, Icon, label]) => (
          <li key={key}>
            <button
              type="button"
              role="switch"
              aria-checked={allow[key]}
              disabled={busy === key}
              onClick={() => toggle(key)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-[13px] hover:bg-white/5 disabled:opacity-60"
            >
              <Icon className="h-4 w-4 text-white/70" aria-hidden="true" />
              <span className="flex-1">{t(label)}</span>
              <span
                aria-hidden="true"
                className={cx(
                  "relative h-5 w-9 rounded-full transition-colors",
                  allow[key] ? "bg-emerald-500" : "bg-white/20",
                )}
              >
                <span
                  className={cx(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[inset-inline-start]",
                    allow[key] ? "start-[1.125rem]" : "start-0.5",
                  )}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy === "mute_all"}
          onClick={() => everyone("mute_all")}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-white/10 text-[12px] font-medium hover:bg-white/15 disabled:opacity-50"
        >
          <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
          {t("host.muteAll")}
        </button>
        <button
          type="button"
          disabled={busy === "cameras_off_all"}
          onClick={() => everyone("cameras_off_all")}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-white/10 text-[12px] font-medium hover:bg-white/15 disabled:opacity-50"
        >
          <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
          {t("host.camerasOffAll")}
        </button>
      </div>
      {message ? (
        <p role="status" className="mt-2 text-[12px] text-white/70">
          {message}
        </p>
      ) : null}
    </section>
  );
}

function InRoomList({ host, sessionId }) {
  const t = useTranslations("Live");
  const participants = useParticipants();
  const [pending, setPending] = useState(null);
  const [message, setMessage] = useState(null);

  async function act(identity, action) {
    setPending(`${identity}:${action}`);
    setMessage(null);
    const r = await moderateAction({ sessionId, identity, action });
    setPending(null);
    if (r?.error)
      setMessage(
        t(
          `host.errors.${HOST_ERRORS.has(r.error) ? r.error : "provider_error"}`,
        ),
      );
  }

  // You first, then everyone else by name.
  const sorted = [...participants].sort((a, b) =>
    a.isLocal
      ? -1
      : b.isLocal
        ? 1
        : (a.name || a.identity).localeCompare(b.name || b.identity),
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
      {message ? (
        <p
          role="alert"
          className="mx-1 mb-2 rounded-lg bg-red-600/20 px-3 py-2 text-[13px] text-red-200"
        >
          {message}
        </p>
      ) : null}
      <ul className="space-y-0.5">
        {sorted.map((p) => {
          const micOn = p.isMicrophoneEnabled;
          const camOn = p.isCameraEnabled;
          const name = p.name || p.identity;
          const busy = pending?.startsWith(`${p.identity}:`);
          return (
            <li
              key={p.identity}
              className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-semibold uppercase">
                {name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">
                  <span dir="auto">{name}</span>
                  <HostTag participant={p} />
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-white/50">
                  {p.isLocal ? t("call.you") : null}
                  {micOn ? (
                    <Mic className="h-3 w-3" aria-label={t("call.micOn")} />
                  ) : (
                    <MicOff className="h-3 w-3" aria-label={t("call.micOff")} />
                  )}
                  {camOn ? (
                    <Video
                      className="h-3 w-3"
                      aria-label={t("call.cameraOn")}
                    />
                  ) : (
                    <VideoOff
                      className="h-3 w-3"
                      aria-label={t("call.cameraOff")}
                    />
                  )}
                </span>
              </span>
              {host && !p.isLocal ? (
                <span className="flex">
                  <IconButton
                    label={t("host.mute", { name })}
                    disabled={busy || !micOn}
                    onClick={() => act(p.identity, "mute")}
                    className="disabled:opacity-30"
                  >
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    label={t("host.cameraOff", { name })}
                    disabled={busy || !camOn}
                    onClick={() => act(p.identity, "camera_off")}
                    className="disabled:opacity-30"
                  >
                    <VideoOff className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    label={t("host.remove", { name })}
                    disabled={busy}
                    onClick={() => act(p.identity, "remove")}
                    className="hover:bg-red-600/40"
                  >
                    <UserX className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** FR36 during the session: who's here, who left, who hasn't joined, minutes so far. */
function AttendanceList({ sessionId }) {
  const t = useTranslations("Live");
  const [state, setState] = useState({ loading: true, students: [] });
  const now = useNow(20_000);

  useEffect(() => {
    let alive = true;
    liveAttendanceAction(sessionId).then((r) => {
      if (alive)
        setState({
          loading: false,
          students: r.students ?? [],
          error: r.error ?? null,
        });
    });
    return () => {
      alive = false;
    };
  }, [sessionId, now]);

  const counts = state.students.reduce(
    (acc, s) => ({ ...acc, [s.status]: (acc[s.status] ?? 0) + 1 }),
    {},
  );
  const tone = {
    present: "bg-success",
    left: "bg-amber-400",
    absent: "bg-white/25",
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
      {state.loading ? (
        <p className="flex items-center gap-2 text-[13px] text-white/60">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t("call.loading")}
        </p>
      ) : state.error ? (
        <p className="text-[13px] text-red-200">
          {t("host.errors.provider_error")}
        </p>
      ) : (
        <>
          <p className="text-[12px] text-white/60">
            {t("call.attendanceSummary", {
              present: counts.present ?? 0,
              left: counts.left ?? 0,
              absent: counts.absent ?? 0,
            })}
          </p>
          <ul className="mt-2 space-y-0.5">
            {state.students.map((s) => (
              <li
                key={s.id}
                className="flex items-center gap-2.5 rounded-lg px-1 py-1.5"
              >
                <span
                  className={cx(
                    "h-2 w-2 shrink-0 rounded-full",
                    tone[s.status],
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-[13px]">
                  <span dir="auto">{s.name || t("attendance.unnamed")}</span>
                </span>
                <span className="shrink-0 text-[12px] text-white/60 tabular-nums">
                  {s.status === "absent"
                    ? t("call.status.absent")
                    : t("call.minutesSoFar", { count: s.minutes })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
