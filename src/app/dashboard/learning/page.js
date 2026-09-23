import { listMyLearning } from "@/repositories/learning-repository";
import { LearningView } from "@/app/dashboard/learning/learning-view";

export const metadata = { title: "My learning | SANAD" };
export const dynamic = "force-dynamic";

export default async function LearningPage() {
  const items = await listMyLearning();
  return <LearningView items={items} />;
}
