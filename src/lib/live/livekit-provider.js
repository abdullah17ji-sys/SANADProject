import {
  AccessToken,
  EgressClient,
  EgressStatus,
  EncodedFileOutput,
  EncodedFileType,
  RoomServiceClient,
  S3Upload,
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

/**
 * @param {ReturnType<typeof import("@/lib/live/config").getLiveConfig>} config
 * @param {ReturnType<typeof import("@/lib/live/config").getRecordingConfig>} [recording]
 *   S3 upload target for recordings; null = recording off
 */
export function createLiveKitProvider(config, recording = null) {
  // The REST APIs live on https:// at the same host as the wss:// signalling URL.
  const host = config.LIVEKIT_URL.replace(/^ws/, "http");
  const rooms = new RoomServiceClient(
    host,
    config.LIVEKIT_API_KEY,
    config.LIVEKIT_API_SECRET,
  );
  let egressClient;
  const egress = () =>
    (egressClient ??= new EgressClient(
      host,
      config.LIVEKIT_API_KEY,
      config.LIVEKIT_API_SECRET,
    ));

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

    /* FR35: room-composite recording uploaded to S3-compatible storage. */

    async startRecording(room, filepath) {
      if (!recording) throw new Error("recording is not configured");
      const output = new EncodedFileOutput({
        fileType: EncodedFileType.MP4,
        filepath,
        output: {
          case: "s3",
          value: new S3Upload({
            accessKey: recording.LIVE_RECORDING_S3_ACCESS_KEY,
            secret: recording.LIVE_RECORDING_S3_SECRET,
            region: recording.LIVE_RECORDING_S3_REGION,
            endpoint: recording.LIVE_RECORDING_S3_ENDPOINT,
            bucket: recording.LIVE_RECORDING_S3_BUCKET,
            forcePathStyle: true,
          }),
        },
      });
      const info = await egress().startRoomCompositeEgress(room, output, {
        layout: "speaker",
      });
      return info.egressId;
    },

    async stopRecording(egressId) {
      try {
        await egress().stopEgress(egressId);
      } catch (error) {
        // Already stopped (the room ended first) is fine.
        if (
          !/not.?found|cannot be stopped|already/i.test(String(error?.message))
        )
          throw error;
      }
    },

    /** "active" | "complete" | "failed", with the file size once complete. */
    async getRecording(egressId) {
      const [info] = await egress().listEgress({ egressId });
      if (!info) return { status: "failed" };
      if (info.status === EgressStatus.EGRESS_COMPLETE) {
        const file = info.fileResults?.[0];
        return {
          status: "complete",
          sizeBytes: file?.size != null ? Number(file.size) : null,
        };
      }
      if (
        info.status === EgressStatus.EGRESS_FAILED ||
        info.status === EgressStatus.EGRESS_ABORTED ||
        info.status === EgressStatus.EGRESS_LIMIT_REACHED
      )
        return { status: "failed" };
      return { status: "active" };
    },
  };
}
