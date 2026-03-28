import { useEffect, useRef, useState } from "react";
import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";

const WASM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

/** SVG viewBox height / width */
const HB_RATIO = 140 / 480;

export interface HeadbandLayout {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
}

interface BBox {
  originX: number;
  originY: number;
  width: number;
  height: number;
  angle?: number;
}

function mapBBoxToHeadband(video: HTMLVideoElement, bbox: BBox): HeadbandLayout | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const cw = video.clientWidth;
  const ch = video.clientHeight;
  if (!vw || !vh || !cw || !ch) return null;

  const scale = Math.max(cw / vw, ch / vh);
  const scaledW = vw * scale;
  const scaledH = vh * scale;
  const offX = (cw - scaledW) / 2;
  const offY = (ch - scaledH) / 2;

  const left = bbox.originX * scale + offX;
  const top = bbox.originY * scale + offY;
  const fw = bbox.width * scale;
  const fh = bbox.height * scale;

  const cx = left + fw / 2;
  const cy = top - fh * 0.05;
  const bandW = Math.min(fw * 1.12, cw * 0.92);
  const angle = typeof bbox.angle === "number" ? bbox.angle : 0;

  return { cx, cy, width: bandW, height: bandW * HB_RATIO, angle };
}

async function createDetector(delegate: "GPU" | "CPU"): Promise<FaceDetector> {
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  return FaceDetector.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    minDetectionConfidence: 0.45,
  });
}

/**
 * Tracks the first detected face and returns headband layout in px
 * relative to the video element's display box (object-fit: cover).
 */
export function useHeadband(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  videoReady: boolean,
): HeadbandLayout | null {
  const [headband, setHeadband] = useState<HeadbandLayout | null>(null);
  const detectorRef = useRef<FaceDetector | null>(null);
  const smoothRef = useRef<{ cx: number | null; cy: number | null; w: number | null; a: number | null }>({
    cx: null,
    cy: null,
    w: null,
    a: null,
  });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!videoReady) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;

    (async () => {
      let detector: FaceDetector;
      try {
        detector = await createDetector("GPU");
      } catch {
        try {
          detector = await createDetector("CPU");
        } catch {
          console.error("Face detector init failed");
          return;
        }
      }
      if (cancelled) return;
      detectorRef.current = detector;

      const loop = () => {
        if (cancelled) return;
        const det = detectorRef.current;
        const vid = videoRef.current;
        if (det && vid && vid.readyState >= 2) {
          const result = det.detectForVideo(vid, performance.now());
          const d = result.detections[0];
          if (d?.boundingBox) {
            const lay = mapBBoxToHeadband(vid, d.boundingBox as BBox);
            if (lay) {
              const s = smoothRef.current;
              const alpha = 0.42;
              if (s.cx == null) {
                s.cx = lay.cx;
                s.cy = lay.cy;
                s.w = lay.width;
                s.a = lay.angle;
              } else {
                s.cx += (lay.cx - s.cx) * alpha;
                s.cy! += (lay.cy - s.cy!) * alpha;
                s.w! += (lay.width - s.w!) * alpha;
                s.a! += (lay.angle - s.a!) * alpha;
              }
              setHeadband({
                cx: s.cx,
                cy: s.cy!,
                width: s.w!,
                height: s.w! * HB_RATIO,
                angle: s.a!,
              });
            }
          } else {
            setHeadband(null);
            smoothRef.current = { cx: null, cy: null, w: null, a: null };
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    })();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      detectorRef.current = null;
      smoothRef.current = { cx: null, cy: null, w: null, a: null };
      setHeadband(null);
    };
  }, [videoRef, videoReady]);

  return headband;
}
