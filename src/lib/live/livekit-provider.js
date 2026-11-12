import {
  AccessToken,
  RoomServiceClient,
  TrackSource,
} from "livekit-server-sdk";

/**
 * LiveKit Cloud implementation of the LiveProvider interface (lib/live/provider.js).
 * Server-only: it holds the API secret.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "lib/live/livekit-provider.js was imported in the browser — never do this.",
  );
}

/** The track sources a student may publish under the room's current switches. */
export function allowedSources(allow) {
  const sources = [];
  if (allow.talk) sources.push(TrackSource.MICROPHONE);
  if (allow.video) sources.push(TrackSource.CAMERA);
  if (allow.share)
    sources.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  return sources;
}

/** @param {ReturnType<typeof import("@/lib/live/config").getLiveConfig>} config */
export function createLiveKitProvider(config) {
  // The REST APIs live on https:// at the same host as the wss:// signalling URL.
  const host = config.LIVEKIT_URL.replace(/^ws/, "http");
  const rooms = new RoomServiceClient(
    host,
    config.LIVEKIT_API_KEY,
    config.LIVEKIT_API_SECRET,
  );

  return {
    serverUrl: config.LIVEKIT_URL,

    async issueToken({ room, identity, name, role, metadata, allow }) {
      const token = new AccessToken(
        config.LIVEKIT_API_KEY,
        config.LIVEKIT_API_SECRET,
        {
          identity,
          name,
          metadata,
          ttl: `${config.LIVE_TOKEN_TTL_MINUTES}m`,
        },
      );
      // NFR10: valid for ONE room. Students may talk, show video and chat, but can't
      // administer the room; the host can (mute / remove go through our server).
      // Recording is not offered, so nobody gets roomRecord.
      token.addGrant({
        room,
        roomJoin: true,
        canPublish:
          role === "host" ||
          Boolean(allow && (allow.talk || allow.video || allow.share)),
        // The host publishes anything; a student only what the room's switches allow.
        ...(role !== "host" && allow
          ? { canPublishSources: allowedSources(allow) }
          : {}),
        canSubscribe: true,
        canPublishData: true,
        canUpdateOwnMetadata: false,
        roomAdmin: role === "host",
      });
      return token.toJwt();
    },

    async endRoom(room) {
      try {
        await rooms.deleteRoom(room);
      } catch (error) {
        // Already gone (nobody joined, or it closed on its own) is fine.
        if (!/not.?found/i.test(String(error?.message))) throw error;
      }
    },

    async removeParticipant(room, identity) {
      await rooms.removeParticipant(room, identity);
    },

    async turnOff(room, identity, kind) {
      const participant = await rooms.getParticipant(room, identity);
      const source =
        kind === "camera" ? TrackSource.CAMERA : TrackSource.MICROPHONE;
      const track = participant.tracks.find(
        (t) => t.source === source && !t.muted,
      );
      if (!track) return false;
      await rooms.mutePublishedTrack(room, identity, track.sid, true);
      return true;
    },

    async setAllowed(room, identity, allow) {
      const sources = allowedSources(allow);
      // Permissions are replaced as a whole. Tracks of a source that is no longer allowed
      // are unpublished by LiveKit.
      await rooms.updateParticipant(room, identity, {
        permission: {
          canSubscribe: true,
          canPublishData: true,
          canPublish: sources.length > 0,
          canPublishSources: sources,
        },
      });
    },

    async listParticipants(room) {
      const list = await rooms.listParticipants(room);
      return list.map((p) => {
        let role = "student";
        try {
          role = JSON.parse(p.metadata || "{}").role ?? "student";
        } catch {}
        return { identity: p.identity, role };
      });
    },
  };
}
