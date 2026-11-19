import { WebhookReceiver } from "livekit-server-sdk";
import { getLiveConfig } from "@/lib/live/config";
import { handleRecordingEnded } from "@/services/live-recording-service";

/**
 * POST /api/live/webhook — LiveKit Cloud's webhook (set its URL in the LiveKit project).
 *
 * FR66: when a recording ends, its file is published as course material straight away.
 * Every request must carry LiveKit's signed Authorization header for this project's API
 * key; anything else is rejected before the body is used. Other events are acknowledged
 * and ignored.
 */
export async function POST(request) {
  const config = getLiveConfig();
  if (!config) return new Response(null, { status: 404 });

  const body = await request.text();
  let event;
  try {
    const receiver = new WebhookReceiver(
      config.LIVEKIT_API_KEY,
      config.LIVEKIT_API_SECRET,
    );
    event = await receiver.receive(
      body,
      request.headers.get("authorization") ?? undefined,
    );
  } catch {
    return new Response(null, { status: 401 });
  }

  if (event.event === "egress_ended" && event.egressInfo?.egressId) {
    const result = await handleRecordingEnded(event.egressInfo.egressId);
    if (!result.ok && result.reason !== "not_found") {
      // LiveKit retries failed deliveries.
      return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 200 });
}
