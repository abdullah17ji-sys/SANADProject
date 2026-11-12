"use client";

import "@livekit/components-styles";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { CallView } from "@/components/live/call-view";

/**
 * Keeps ONE live call connected across dashboard pages, so a participant can minimize the
 * meeting to a floating player and keep browsing (lessons, materials) without leaving it.
 * The room page only shows the lobby and calls start(); this provider owns the connection.
 */

const LiveCallContext = createContext(null);

export function useLiveCall() {
  return useContext(LiveCallContext);
}

export function LiveCallProvider({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  // { conn: { token, serverUrl, host }, session: { id, title, courseTitle }, backHref,
  //   audio, video, joinedAt }
  const [call, setCall] = useState(null);
  const [minimized, setMinimized] = useState(false);
  const left = useRef(false);

  const sendLeave = useCallback((sessionId) => {
    if (left.current) return;
    left.current = true;
    // FR64: the leave is recorded even when the tab closes.
    navigator.sendBeacon?.(`/api/live/sessions/${sessionId}/leave`);
  }, []);

  const start = useCallback((next) => {
    left.current = false;
    setMinimized(false);
    setCall({ ...next, joinedAt: Date.now() });
  }, []);

  // The latest call, for handlers that run after renders (disconnect, leave).
  const callRef = useRef(null);
  useEffect(() => {
    callRef.current = call;
  }, [call]);

  const finish = useCallback(
    ({ navigate = true } = {}) => {
      const current = callRef.current;
      if (current) {
        sendLeave(current.session.id);
        if (navigate) router.push(current.backHref);
      }
      setCall(null);
      setMinimized(false);
      if (document.fullscreenElement)
        document.exitFullscreen?.().catch(() => {});
    },
    [router, sendLeave],
  );

  useEffect(() => {
    if (!call) return undefined;
    const onHide = () => sendLeave(call.session.id);
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [call, sendLeave]);

  const value = useMemo(
    () => ({
      call,
      minimized,
      start,
      minimize: () => {
        if (document.fullscreenElement)
          document.exitFullscreen?.().catch(() => {});
        setMinimized(true);
        // On the session's own page there is nothing to browse: go back to the course.
        if (call && pathname === `/dashboard/live/${call.session.id}`)
          router.push(call.backHref);
      },
      expand: () => setMinimized(false),
      finish,
    }),
    [call, minimized, start, finish, pathname, router],
  );

  return (
    <LiveCallContext.Provider value={value}>
      {children}
      {/* Room to scroll the page clear of the floating player while it is minimized. */}
      {call && minimized ? (
        <div aria-hidden="true" className="h-60 lg:h-72" />
      ) : null}
      {call ? (
        // Our own wrapper does the positioning: LiveKit's stylesheet sets its container to
        // position: relative, which would override a fixed class on LiveKitRoom itself.
        <div
          className={
            minimized
              ? "fixed end-3 bottom-3 z-[70] w-[min(17rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl shadow-2xl ring-1 ring-black/20 lg:end-4 lg:bottom-4 lg:w-80"
              : "fixed inset-0 z-[70]"
          }
        >
          <LiveKitRoom
            serverUrl={call.conn.serverUrl}
            token={call.conn.token}
            connect
            audio={call.audio}
            video={call.video}
            // NFR09: livekit-client reconnects dropped participants automatically.
            options={{ adaptiveStream: true, dynacast: true }}
            // Leaving from the minimized player keeps the student on the page they're reading.
            onDisconnected={() => finish({ navigate: !minimized })}
            onError={(e) => console.error("[live] room error:", e?.message)}
            data-lk-theme="default"
            className="h-full w-full"
          >
            <RoomAudioRenderer />
            <CallView />
          </LiveKitRoom>
        </div>
      ) : null}
    </LiveCallContext.Provider>
  );
}
