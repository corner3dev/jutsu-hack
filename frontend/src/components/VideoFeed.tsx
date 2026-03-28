import { useRef, useEffect, useImperativeHandle, forwardRef } from "react";

interface VideoFeedProps {
  /** MediaStream for local camera, or a string URL/data-URI for opponent frames */
  source: MediaStream | string | null;
  /** Mirror the video horizontally (typically true for local camera) */
  mirrored?: boolean;
  className?: string;
  /** Called when the video element is ready (readyState >= 2) */
  onReady?: () => void;
}

/**
 * Renders a live video feed from either a MediaStream or an image URL.
 * Architected so swapping to WebRTC later only changes what `source` is passed.
 */
const VideoFeed = forwardRef<HTMLVideoElement, VideoFeedProps>(
  ({ source, mirrored = false, className = "", onReady }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);

    useImperativeHandle(ref, () => videoRef.current!);

    useEffect(() => {
      const el = videoRef.current;
      if (!el) return;

      if (source instanceof MediaStream) {
        el.srcObject = source;
      } else {
        el.srcObject = null;
      }
    }, [source]);

    const handleCanPlay = () => onReady?.();
    const mirrorClass = mirrored ? "scale-x-[-1]" : "";

    // No source — placeholder
    if (!source) {
      return (
        <div className={`bg-card flex items-center justify-center ${className}`}>
          <span className="text-muted text-sm">Waiting for video...</span>
        </div>
      );
    }

    // Image URL / data-URI — opponent frames via WebSocket relay
    if (typeof source === "string") {
      return (
        <img
          src={source}
          alt="Opponent"
          className={`object-cover ${mirrorClass} ${className}`}
        />
      );
    }

    // MediaStream — local camera
    return (
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        onCanPlay={handleCanPlay}
        className={`object-cover ${mirrorClass} ${className}`}
      />
    );
  },
);

VideoFeed.displayName = "VideoFeed";

export default VideoFeed;
