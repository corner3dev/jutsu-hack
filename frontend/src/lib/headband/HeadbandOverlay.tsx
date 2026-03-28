import headbandSvg from "/naruto_headband.svg";
import headband2Svg from "/naruto_head2.svg";
import type { HeadbandLayout } from "./useHeadband";

interface HeadbandOverlayProps {
  layout: HeadbandLayout | null;
  playerId?: 1 | 2;
}

/**
 * Renders a Konoha headband SVG overlay positioned on a detected face.
 * Parent must be position:relative with the same dimensions as the video element.
 */
export default function HeadbandOverlay({ layout, playerId = 1 }: HeadbandOverlayProps) {
  if (!layout) return null;

  const { cx, cy, width, height, angle } = layout;
  
  // Use the second headband for player 2
  const src = playerId === 2 ? headband2Svg : headbandSvg;

  return (
    <img
      src={src}
      alt=""
      className="pointer-events-none absolute"
      style={{
        left: cx - width / 2,
        top: cy - height / 2,
        width,
        height,
        transform: `rotate(${angle}deg)`,
        transformOrigin: "center center",
      }}
    />
  );
}
