import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useStore } from "@/stores";
import type { PlayerStats } from "@/types";

const LS_GAME_ID = "justsu_game_id";
const LS_PLAYER_ID = "justsu_player_id";

interface GameOverOverlayProps {
  won: boolean;
  localStats: PlayerStats | null;
  opponentStats: PlayerStats | null;
}

export default function GameOverOverlay({ won, localStats, opponentStats }: GameOverOverlayProps) {
  const navigate = useNavigate();
  const clearGame = useStore((s) => s.clearGame);

  const handleReturnHome = () => {
    localStorage.removeItem(LS_GAME_ID);
    localStorage.removeItem(LS_PLAYER_ID);
    sessionStorage.removeItem(LS_GAME_ID);
    sessionStorage.removeItem(LS_PLAYER_ID);
    clearGame();
    navigate("/", { replace: true });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="absolute inset-0 z-50 flex items-center justify-center bg-bg/90 backdrop-blur-md"
    >
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", duration: 0.6, delay: 0.2 }}
        className="flex flex-col items-center gap-8 p-12"
      >
        {/* Victory / Defeat title */}
        <motion.h1
          initial={{ y: -40 }}
          animate={{ y: 0 }}
          transition={{ type: "spring", duration: 0.8, delay: 0.3 }}
          className={`text-7xl font-black tracking-wider ${
            won
              ? "text-leaf-light drop-shadow-[0_0_30px_rgba(92,242,156,0.5)]"
              : "text-sharingan-light drop-shadow-[0_0_30px_rgba(255,77,106,0.5)]"
          }`}
        >
          {won ? "VICTORY" : "DEFEAT"}
        </motion.h1>

        {/* Stats */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6 }}
          className="flex gap-12"
        >
          <StatColumn label="You" stats={localStats} highlight={won} />
          <div className="w-px bg-border" />
          <StatColumn label="Opponent" stats={opponentStats} highlight={!won} />
        </motion.div>

        {/* Return Home button */}
        <motion.button
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 }}
          onClick={handleReturnHome}
          className="mt-4 px-8 py-4 rounded-xl font-semibold text-lg bg-gradient-to-b from-accent to-accent-dark text-white shadow-lg shadow-accent/20 hover:shadow-accent/40 transition-shadow cursor-pointer"
        >
          Return Home
        </motion.button>
      </motion.div>
    </motion.div>
  );
}

function StatColumn({
  label,
  stats,
  highlight,
}: {
  label: string;
  stats: PlayerStats | null;
  highlight: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-3 min-w-[120px]">
      <span
        className={`text-sm font-bold uppercase tracking-widest ${
          highlight ? "text-leaf-light" : "text-muted"
        }`}
      >
        {label}
      </span>
      <div className="flex flex-col items-center gap-1">
        <span className="text-muted text-xs uppercase">HP Remaining</span>
        <span className="text-2xl font-bold text-text">
          {stats ? Math.max(0, stats.hp) : "—"}
        </span>
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-muted text-xs uppercase">Chakra</span>
        <span className="text-lg font-semibold text-rasengan-light">
          {stats ? stats.chakra : "—"}
        </span>
      </div>
    </div>
  );
}
