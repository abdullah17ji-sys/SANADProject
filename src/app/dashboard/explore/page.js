import { listCatalog } from "@/repositories/learning-repository";
import { ExploreView } from "@/app/dashboard/explore/explore-view";

export const metadata = { title: "Explore courses | SANAD" };
export const dynamic = "force-dynamic";

export default async function ExplorePage({ searchParams }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 80) : "";
  const courses = await listCatalog(query);
  return <ExploreView courses={courses} query={query} />;
}
