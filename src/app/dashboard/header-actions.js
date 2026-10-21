"use server";

import { isInstructorAccount } from "@/repositories/academy-repository";
import { idSchema } from "@/lib/courses/validation";
import {
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  searchWorkspace,
} from "@/repositories/workspace-repository";

/** Server Actions behind the dashboard header (bell and search). Each re-checks the session. */

export async function listNotificationsAction() {
  return listNotifications({ instructor: await isInstructorAccount() });
}

export async function markNotificationReadAction(id) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false };
  return markNotificationRead(parsed.data);
}

export async function markAllNotificationsReadAction() {
  return markAllNotificationsRead({ instructor: await isInstructorAccount() });
}

export async function deleteNotificationAction(id) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false };
  return deleteNotification(parsed.data);
}

export async function searchAction(query) {
  return searchWorkspace(query, { instructor: await isInstructorAccount() });
}
