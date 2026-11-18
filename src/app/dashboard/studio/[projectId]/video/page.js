import { notFound } from "next/navigation";
import { getVideoOverview } from "@/lib/studio/video/service";
import { VideoTab } from "@/components/studio/video/video-tab";

export const metadata = { title: "Video | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Preview props and render requests are Server Actions of this page.
export const maxDuration = 300;

/** Video tab: preview each lesson with Remotion, render MP4s, download them. */
export default async function StudioVideoPage({ params }) {
  const { projectId } = await params;
  const overview = await getVideoOverview(projectId);
  if (!overview.ok) notFound();

  return (
    <VideoTab
      projectId={overview.project.id}
      language={overview.project.language}
      lessons={overview.lessons}
    />
  );
}
