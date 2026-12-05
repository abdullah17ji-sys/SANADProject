"use client";

import { useEffect, useState } from "react";

/**
 * True for a couple of seconds after a save. Pass the `savedAt` timestamp a
 * Server Action returns; the "Saved" note hides itself when the timer runs out.
 * Derived rather than stored, so it costs no extra render pass.
 */
export function useSavedFlash(savedAt, ms = 2500) {
  const [hiddenSaveAt, setHiddenSaveAt] = useState(null);
  useEffect(() => {
    if (!savedAt) return;
    const id = setTimeout(() => setHiddenSaveAt(savedAt), ms);
    return () => clearTimeout(id);
  }, [savedAt, ms]);
  return Boolean(savedAt) && hiddenSaveAt !== savedAt;
}
