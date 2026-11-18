"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * One shared <audio> for the whole Voice tab, so starting a sample stops the previous one.
 * play(key, src) toggles when the same key is already playing.
 */
export function usePreviewPlayer() {
  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const [playingKey, setPlayingKey] = useState(null);

  const releaseObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "none";
    const onEnd = () => setPlayingKey(null);
    audio.addEventListener("ended", onEnd);
    audio.addEventListener("error", onEnd);
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.removeEventListener("ended", onEnd);
      audio.removeEventListener("error", onEnd);
      audio.src = "";
      releaseObjectUrl();
      audioRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.pause();
    setPlayingKey(null);
  }, []);

  const play = useCallback(
    async (key, src, { objectUrl = false } = {}) => {
      const audio = audioRef.current;
      if (!audio || !src) return;
      if (playingKey === key && !audio.paused) {
        stop();
        return;
      }
      audio.pause();
      releaseObjectUrl();
      if (objectUrl) objectUrlRef.current = src;
      audio.src = src;
      setPlayingKey(key);
      try {
        await audio.play();
      } catch {
        setPlayingKey(null);
      }
    },
    [playingKey, stop],
  );

  return { play, stop, playingKey };
}
