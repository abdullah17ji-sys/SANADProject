import { notFound } from "next/navigation";
import { loadPublishOverview } from "@/lib/studio/publish/overview";
import { PublishView } from "@/components/studio/publish/publish-view";

export const metadata = { title: "Publish | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Publishing copies every lesson video and builds every notes deck in one Server Action.
export const maxDuration = 300;

export default async function StudioPublishPage({ params }) {
  const { projectId } = await params;
  const overview = await loadPublishOverview(projectId);
  if (!overview) notFound();
  return <PublishView overview={overview} />;
}
