import { notFound } from "next/navigation";
import { getVoiceOverview } from "@/lib/studio/voice/service";
import { TTS_MODELS } from "@/lib/elevenlabs/models";
import { VoiceView } from "@/components/studio/voice/voice-view";

export const metadata = { title: "Voice | AI Studio | SANAD" };
export const dynamic = "force-dynamic";
// Narration of a whole lesson runs inside a Server Action of this page.
export const maxDuration = 300;

export default async function StudioVoicePage({ params }) {
  const { projectId } = await params;
  const overview = await getVoiceOverview(projectId);
  if (!overview.ok) notFound();

  return (
    <VoiceView
      projectId={projectId}
      configured={overview.configured}
      language={overview.language}
      voice={overview.voice}
      lessons={overview.lessons}
      models={TTS_MODELS}
    />
  );
}
