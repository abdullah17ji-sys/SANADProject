"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

export function PlayerSkeleton() {
  return (
    <div className="flex aspect-video w-full items-center justify-center rounded-[1.5rem] border border-border bg-paper-sunken">
      <Loader2 className="h-6 w-6 animate-spin text-ink-muted" aria-hidden="true" />
    </div>
  );
}

// Remotion's <Player> (and the compositions) only run in the browser.
export const DemoPlayer = dynamic(() => import("@/components/studio/video/demo-player"), {
  ssr: false,
  loading: PlayerSkeleton,
});

export const LessonPlayer = dynamic(() => import("@/components/studio/video/lesson-player"), {
  ssr: false,
  loading: PlayerSkeleton,
});
