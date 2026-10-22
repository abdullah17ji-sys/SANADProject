"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  ENROLLMENT_EVENT,
  subscribeToEnrollmentChanges,
} from "@/lib/realtime/enrollment-live";

/** Several students joining at once cause one refresh, not one each. */
const DEBOUNCE_MS = 800;

/**
 * Keeps an instructor's open dashboard page live: when a student joins or
 * leaves one of their courses, the server components re-render with fresh
 * numbers. Renders nothing.
 */
export function LiveRefresh({ userId }) {
  const router = useRouter();

  useEffect(() => {
    let timer = null;
    const stop = subscribeToEnrollmentChanges(createClient(), userId, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        router.refresh();
        window.dispatchEvent(new Event(ENROLLMENT_EVENT));
      }, DEBOUNCE_MS);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [userId, router]);

  return null;
}
