import { createContext, useContext } from "react";

/** Shared, render-wide values: theme, labels, normalized props. Provided by <LessonVideo>. */
export const VideoContext = createContext(null);

export function useVideo() {
  const value = useContext(VideoContext);
  if (!value) throw new Error("useVideo must be used inside <LessonVideo>");
  return value;
}
