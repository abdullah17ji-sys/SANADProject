"use client";

import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import * as samples from "@/studio-video/fixtures/sample-props";
import { VideoPropsSchema } from "@/lib/studio/schemas";
import LessonPlayer from "@/components/studio/video/lesson-player";

/**
 * Every export of the motion-graphics fixtures that is a valid VideoProps, preferring the one in
 * the requested language. The fixture module is owned by the motion-graphics feature, so we do
 * not assume its export names.
 */
export function pickSampleProps(moduleExports, language) {
  const candidates = [];
  for (const value of Object.values(moduleExports ?? {})) {
    const parsed = VideoPropsSchema.safeParse(value);
    if (parsed.success) candidates.push(parsed.data);
  }
  return candidates.find((p) => p.language === language) ?? candidates[0] ?? null;
}

/** Browser only (next/dynamic ssr:false): sample lesson in the studio's motion-graphics style. */
export default function DemoPlayer({ language, label, errorLabel, unavailableLabel }) {
  const props = useMemo(() => pickSampleProps(samples, language), [language]);
  if (!props) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-[1.5rem] border border-dashed border-border bg-paper-sunken p-6 text-center">
        <Sparkles className="h-6 w-6 text-ink-muted" aria-hidden="true" />
        <p className="text-sm text-ink-muted">{unavailableLabel}</p>
      </div>
    );
  }
  return <LessonPlayer props={props} label={label} errorLabel={errorLabel} />;
}
