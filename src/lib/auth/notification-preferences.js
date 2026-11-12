export const NOTIFICATION_KEYS = [
  "newEnrollments",
  "courseCompletions",
  "studentQuestions",
  "monthlyReport",
  "productUpdates",
  "teachingTips",
];

export function mergeNotificationPreferences(previous, formData, instructor) {
  const prefs =
    previous && typeof previous === "object" && !Array.isArray(previous)
      ? { ...previous }
      : {};
  const visible = instructor ? NOTIFICATION_KEYS : ["productUpdates"];
  const submitted = new Set(formData.getAll("preference"));
  for (const key of visible) {
    // An unchecked visible checkbox is false; a field not rendered/submitted
    // must not overwrite a preference from another account context.
    if (submitted.has(key)) prefs[key] = formData.get(key) === "on";
  }
  return prefs;
}
