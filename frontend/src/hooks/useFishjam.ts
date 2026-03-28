import { useEffect, useRef } from "react";
import { FishjamClient } from "@fishjam-dev/ts-client";
import type { TrackContext } from "@fishjam-dev/ts-client";
import { useStore } from "@/stores";
import { apiUrl, fishjamSignaling } from "@/config";

/**
 * Connects to Fishjam WebRTC media server for real-time video/audio
 * exchange between players. Replaces the old WebSocket frame-relay approach.
 */
export function useFishjam(gameId: string | null, playerId: 1 | 2 | null) {
  const clientRef = useRef<FishjamClient<Record<string, never>, { type: "camera" | "microphone" }> | null>(null);
  const joinedRef = useRef(false);
  const publishedTrackIdsRef = useRef<Set<string>>(new Set());
  const localStream = useStore((s) => s.localStream);
  const setOpponentStream = useStore((s) => s.setOpponentStream);

  async function publishLocalTracks(
    client: FishjamClient<Record<string, never>, { type: "camera" | "microphone" }>,
    stream: MediaStream | null,
  ) {
    if (!stream) {
      console.log("[Fishjam] publishLocalTracks: no stream");
      return;
    }
    const tracks = stream.getTracks();
    console.log("[Fishjam] publishLocalTracks: stream has", tracks.length, "tracks:", tracks.map(t => `${t.kind}:${t.id}:${t.readyState}`));
    // Publish video first (most important), then audio — sequentially to avoid SDP conflicts
    const sorted = [...tracks].sort((a, b) => (a.kind === "video" ? -1 : 1) - (b.kind === "video" ? -1 : 1));
    for (const track of sorted) {
      if (publishedTrackIdsRef.current.has(track.id)) {
        console.log("[Fishjam] Track already published, skipping:", track.kind, track.id);
        continue;
      }
      publishedTrackIdsRef.current.add(track.id);
      const meta = { type: track.kind === "video" ? "camera" as const : "microphone" as const };
      console.log("[Fishjam] Publishing track:", track.kind, track.id, meta);
      try {
        const trackId = await client.addTrack(track, stream, meta);
        console.log("[Fishjam] Track published successfully:", track.kind, trackId);
      } catch (err) {
        console.error("[Fishjam] addTrack FAILED for", track.kind, track.id, err);
        publishedTrackIdsRef.current.delete(track.id);
      }
    }
  }

  useEffect(() => {
    if (!gameId || !playerId) return;

    let cancelled = false;
    joinedRef.current = false;
    publishedTrackIdsRef.current.clear();

    const client = new FishjamClient<Record<string, never>, { type: "camera" | "microphone" }>({
      reconnect: true,
    });
    clientRef.current = client;

    async function connect() {
      const res = await fetch(apiUrl("/api/game/join"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game_id: gameId, player_id: playerId }),
      });
      if (!res.ok || cancelled) return;
      const data = await res.json();
      if (!data.fishjam || cancelled) {
        console.warn("Fishjam not available, video relay disabled");
        return;
      }

      const { token } = data.fishjam;
      const signaling = fishjamSignaling();

      client.on("joined", (peerId, peers, components) => {
        console.log("[Fishjam] Joined as", peerId, "peers in room:", peers.length, peers, "components:", components);
        joinedRef.current = true;
        const stream = useStore.getState().localStream;
        publishLocalTracks(client, stream);
      });

      client.on("peerJoined", (peer) => {
        console.log("[Fishjam] Peer joined:", peer.id, peer);
      });

      client.on("peerLeft", (peer) => {
        console.log("[Fishjam] Peer left:", peer.id);
      });

      client.on("trackAdded", (ctx) => {
        console.log("[Fishjam] Track added: trackId=" + ctx.trackId +
          " kind=" + ctx.track?.kind +
          " hasStream=" + !!ctx.stream +
          " endpoint=" + ctx.endpoint?.id +
          " metadata=" + JSON.stringify(ctx.metadata) +
          " rawMetadata=" + JSON.stringify(ctx.rawMetadata));
      });

      client.on(
        "trackReady",
        (ctx: TrackContext<Record<string, never>, { type: "camera" | "microphone" }>) => {
          const videoTracks = ctx.stream?.getVideoTracks().length ?? 0;
          const audioTracks = ctx.stream?.getAudioTracks().length ?? 0;
          console.log("[Fishjam] Track ready: trackId=" + ctx.trackId +
            " kind=" + ctx.track?.kind +
            " hasStream=" + !!ctx.stream +
            " videoTracks=" + videoTracks +
            " audioTracks=" + audioTracks +
            " endpoint=" + ctx.endpoint?.id +
            " metadata=" + JSON.stringify(ctx.metadata));
          if (ctx.stream) {
            // Accept any stream that has video tracks OR is a video track kind
            if (videoTracks > 0 || ctx.track?.kind === "video") {
              console.log("[Fishjam] >>> Setting opponent stream for track " + ctx.trackId);
              setOpponentStream(ctx.stream);
            } else {
              console.log("[Fishjam] Skipping non-video track: " + ctx.track?.kind);
            }
          } else {
            console.log("[Fishjam] WARNING: trackReady but ctx.stream is null!");
          }
        },
      );

      client.on("trackRemoved", (ctx) => {
        console.log("[Fishjam] Track removed:", ctx.trackId);
        setOpponentStream(null);
      });

      client.on("disconnected", () => {
        console.log("[Fishjam] Disconnected");
        joinedRef.current = false;
        publishedTrackIdsRef.current.clear();
        setOpponentStream(null);
      });

      client.on("connectionError", (err) => {
        console.error("[Fishjam] Connection error:", err);
      });

      client.on("authSuccess", () => {
        console.log("[Fishjam] Auth success");
      });

      client.on("authError", (reason) => {
        console.error("[Fishjam] Auth error:", reason);
      });

      await client.connect({
        peerMetadata: {},
        token,
        signaling,
      });
    }

    connect().catch((err) => console.error("Fishjam connect failed:", err));

    return () => {
      cancelled = true;
      client.disconnect();
      clientRef.current = null;
      joinedRef.current = false;
      publishedTrackIdsRef.current.clear();
      setOpponentStream(null);
    };
  }, [gameId, playerId, setOpponentStream]);

  // Publish local tracks if they arrive after the Fishjam join
  useEffect(() => {
    const client = clientRef.current;
    if (!client || !joinedRef.current) return;
    publishLocalTracks(client, localStream);
  }, [localStream]);

  return clientRef;
}
