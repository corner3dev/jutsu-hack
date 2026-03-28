import { useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import VideoFeed from "@/components/VideoFeed";
import HealthBar from "./HealthBar";
import ChakraBar from "./ChakraBar";
import { useHeadband, HeadbandOverlay } from "@/lib/headband";
import type { PlayerStats, PendingJutsu } from "@/types";

interface PlayerSideProps {
  /** "local" = this client's player, "opponent" = the other player */
  side: "local" | "opponent";
  source: MediaStream | string | null;
  stats: PlayerStats | null;
  pending: PendingJutsu | null;
  playerLabel: string;
  playerId?: 1 | 2;
}

export default function PlayerSide({
  side,
  source,
  stats,
  pending,
  playerLabel,
  playerId = 1,
}: PlayerSideProps) {
  const isLocal = side === "local";
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);

  const headband = useHeadband(videoRef, videoReady);

  const hp = stats?.hp ?? 100;
  const chakra = stats?.chakra ?? 100;
  const state = stats?.state ?? "idle";

  return (
    <div className="flex flex-col flex-1 min-w-0 gap-2">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 min-h-[40px]">
        <span className="font-bold text-base truncate">{playerLabel}</span>
        <AnimatePresence>
          {state === "casting" && pending && (
            <motion.span
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="text-accent text-sm font-medium truncate ml-2"
            >
              {pending.jutsu_name}
            </motion.span>
          )}
        </AnimatePresence>
        {state === "casting" && !isLocal && (
          <span className="bg-accent/20 text-accent px-2 py-0.5 rounded text-xs font-semibold ml-2 shrink-0">
            CASTING
          </span>
        )}
        {state === "chakra_boost" && (
          <span className="bg-rasengan/20 text-rasengan-light px-2 py-0.5 rounded text-xs font-semibold ml-2 shrink-0">
            CHARGING
          </span>
        )}
      </div>

      {/* Video feed with overlays */}
      <div className="relative flex-1 rounded-lg overflow-hidden bg-card">
        <VideoFeed
          source={source}
          mirrored={isLocal}
          className="w-full h-full"
          ref={videoRef}
          onReady={() => setVideoReady(true)}
        />

        {/* Headband overlay (mirrored for local video) */}
        {headband && (
          <div className={`absolute inset-0 ${isLocal ? "scale-x-[-1]" : ""}`}>
            <HeadbandOverlay layout={headband} playerId={playerId} />
          </div>
        )}

        {/* Chakra boost aura overlay */}
        <AnimatePresence>
          {state === "chakra_boost" && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0.15, 0.35, 0.15] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
              className="absolute inset-0 rounded-lg"
              style={{
                background:
                  "radial-gradient(ellipse at center, var(--color-rasengan-light) 0%, transparent 70%)",
              }}
            />
          )}
        </AnimatePresence>
      </div>

      {/* HP & Chakra bars */}
      <div className="px-3 pb-1 flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-sharingan-light font-bold w-6">HP</span>
          <div className="flex-1">
            <HealthBar value={hp} />
          </div>
          <span className="text-[10px] text-muted w-7 text-right">{hp}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-rasengan-light font-bold w-6">CP</span>
          <div className="flex-1">
            <ChakraBar value={chakra} />
          </div>
          <span className="text-[10px] text-muted w-7 text-right">{chakra}</span>
        </div>
      </div>
    </div>
  );
}
