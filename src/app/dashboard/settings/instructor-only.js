import { redirect } from "next/navigation";
import { isInstructorAccount } from "@/repositories/academy-repository";

/**
 * Academy settings pages are for instructor accounts. A student who opens one
 * (old link, typed URL) is sent to their own profile instead. This is a UI
 * redirect only: the academy data itself is protected by RLS.
 */
export async function requireInstructorSettings() {
  if (!(await isInstructorAccount())) redirect("/dashboard/settings/profile");
}
