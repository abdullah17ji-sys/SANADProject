import { redirect } from "next/navigation";
import { listCatalog } from "@/repositories/learning-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { ExploreView } from "@/app/dashboard/explore/explore-view";

export const metadata = { title: "Explore courses | SANAD" };
export const dynamic = "force-dynamic";

export default async function ExplorePage({ searchParams }) {
  // Instructor accounts don't browse courses as students.
  if (await isInstructorAccount()) redirect("/dashboard");
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 80) : "";
  const courses = await listCatalog(query);
  return <ExploreView courses={courses} query={query} />;
}
