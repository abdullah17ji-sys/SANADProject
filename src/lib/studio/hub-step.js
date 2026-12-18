/**
 * The 5 steps the Studio hub shows for a project (design-lab review, section 0c). They group
 * the in-project tabs; STUDIO_TABS and OVERVIEW_STAGES stay the in-project navigation.
 */
export const HUB_STEPS = ["brief", "syllabus", "lessons", "media", "publish"];

// studio_projects.stage -> 1-based hub step. `media` means every lesson has content, a
// storyboard and narration but quizzes or the final exam are missing, so it stays on step 3.
// No stage value records partial media work, so step 4 is never shown from `stage` alone.
const STAGE_STEP = {
  idea: 1,
  brief: 2,
  syllabus: 3,
  content: 3,
  media: 3,
  ready: 5,
};

/**
 * Where a project stands on the hub, from the data the hub page already loads.
 * Pending follow-up: the approved design derives the step from live data (brief, lesson
 * rows, lesson statuses, final exam, ready videos, course_id). That needs a hub loader
 * change that is not approved yet; until then this reads `stage` and `hasBrief` only.
 * Pure; safe in the browser.
 * @param {{ stage?: string, hasBrief?: boolean } | undefined} project
 * @returns {{ published: boolean, step: number | null, key: string | null }}
 */
export function hubStep(project) {
  const { stage, hasBrief } = project ?? {};
  if (stage === "published") return { published: true, step: null, key: null };
  let step = STAGE_STEP[stage] ?? 1;
  // A brief written before `stage` moved on still counts as step 1 done.
  if (step === 1 && hasBrief) step = 2;
  return { published: false, step, key: HUB_STEPS[step - 1] };
}
