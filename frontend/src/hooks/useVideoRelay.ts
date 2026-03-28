import { useEffect, useRef } from "react";
import { useStore } from "@/stores";
import { wsUrl } from "@/config";

const FRAME_INTERVAL = 100; // ~10 fps
const CAPTURE_W = 320;
const CAPTURE_H = 240;
const JPEG_QUALITY = 0.6;
const RECONNECT_DELAY = 1500;

/**
 * Opens a video WebSocket to relay local camera frames to the opponent
 * and receive opponent frames into the Zustand store.
 */
export function useVideoRelay(gameId: string | null, playerId: 1 | 2 | null) {
  const wsRef = useRef<WebSocket | null>(null);
  const localStream = useStore((s) => s.localStream);
  const setOpponentFrame = useStore((s) => s.setOpponentFrame);

  // Connect to video relay WebSocket
  useEffect(() => {
    if (!gameId || !playerId) return;

    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(
        wsUrl(`/ws/video/${gameId}/${playerId}`),
      );
      wsRef.current = ws;

      ws.onmessage = (event) => {
        // Opponent frame received — could be base64 text or binary
        if (typeof event.data === "string") {
          setOpponentFrame(`data:image/jpeg;base64,${event.data}`);
        } else if (event.data instanceof Blob) {
          const url = URL.createObjectURL(event.data);
          setOpponentFrame(url);
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = setTimeout(connect, RECONNECT_DELAY);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [gameId, playerId, setOpponentFrame]);

  // Send local camera frames at a fixed interval
  useEffect(() => {
    if (!localStream) return;

    const video = document.createElement("video");
    video.srcObject = localStream;
    video.muted = true;
    video.playsInline = true;
    void video.play().catch(() => {});

    const canvas = document.createElement("canvas");
    canvas.width = CAPTURE_W;
    canvas.height = CAPTURE_H;
    const ctx = canvas.getContext("2d")!;

    const interval = setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (video.readyState < 2) return;

      ctx.drawImage(video, 0, 0, CAPTURE_W, CAPTURE_H);
      const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
      const base64 = dataUrl.split(",")[1];
      ws.send(base64);
    }, FRAME_INTERVAL);

    return () => {
      clearInterval(interval);
      video.pause();
      video.srcObject = null;
    };
  }, [localStream]);

  return wsRef;
}
