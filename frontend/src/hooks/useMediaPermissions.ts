import { useEffect } from "react";
import { useStore } from "@/stores";

/**
 * Requests camera + microphone permissions on mount.
 * Stores the MediaStream and an AnalyserNode (for waveform viz) in Zustand.
 */
export function useMediaPermissions() {
  const setLocalStream = useStore((s) => s.setLocalStream);
  const setMicAnalyser = useStore((s) => s.setMicAnalyser);
  const setPermissionsGranted = useStore((s) => s.setPermissionsGranted);
  const permissionsGranted = useStore((s) => s.permissionsGranted);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;

    async function init() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });

        setLocalStream(stream);
        setPermissionsGranted(true);

        // Set up AnalyserNode for mic waveform visualization
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 32; // yields 16 frequency bins — pick ~5-10 for display
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);
        setMicAnalyser(analyser);
      } catch (err) {
        console.error("Media permissions denied:", err);
        setPermissionsGranted(false);
      }
    }

    init();

    return () => {
      stream?.getTracks().forEach((t) => t.stop());
      audioCtx?.close();
      setLocalStream(null);
      setMicAnalyser(null);
    };
  }, [setLocalStream, setMicAnalyser, setPermissionsGranted]);

  return permissionsGranted;
}
