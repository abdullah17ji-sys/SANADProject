import { redirect } from "next/navigation";
import { listMyLearning } from "@/repositories/learning-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { LearningView } from "@/app/dashboard/learning/learning-view";

export const metadata = { title: "My learning | SANAD" };
export const dynamic = "force-dynamic";

export default async function LearningPage() {
  // Instructor accounts don't join courses as students.
  if (await isInstructorAccount()) redirect("/dashboard");
  const items = await listMyLearning();
  return <LearningView items={items} />;
}
