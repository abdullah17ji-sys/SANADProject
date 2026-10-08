import { redirect } from "next/navigation";
import { isInstructorAccount } from "@/repositories/academy-repository";

// Instructors start on their academy settings; students on their profile.
export default async function SettingsIndexPage() {
  redirect(
    (await isInstructorAccount())
      ? "/dashboard/settings/general"
      : "/dashboard/settings/profile",
  );
}
