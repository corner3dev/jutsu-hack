import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { toggleMute, isMuted } from "@/lib/backgroundMusic";
import { apiUrl } from "@/config";

const LS_GAME_ID = "justsu_game_id";
const LS_PLAYER_ID = "justsu_player_id";

export default function HomePage() {
  const navigate = useNavigate();
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [muted, setMuted] = useState(isMuted);

  const handleToggleMute = useCallback(() => {
    setMuted(toggleMute());
  }, []);

  // Check localStorage for an active game on mount
  useEffect(() => {
    const savedGameId = localStorage.getItem(LS_GAME_ID);
    const savedPlayerId = localStorage.getItem(LS_PLAYER_ID);

    if (!savedGameId || !savedPlayerId) {
      setLoading(false);
      return;
    }

    // Verify with backend that game is still active
    fetch(apiUrl(`/api/game/${savedGameId}`))
      .then((res) => {
        if (!res.ok) throw new Error("not found");
        return res.json();
      })
      .then((data) => {
        if (data.finished) {
          // Game is over, clear session
          localStorage.removeItem(LS_GAME_ID);
          localStorage.removeItem(LS_PLAYER_ID);
        } else {
          setActiveGameId(savedGameId);
        }
      })
      .catch(() => {
        // Game doesn't exist, clear stale session
        localStorage.removeItem(LS_GAME_ID);
        localStorage.removeItem(LS_PLAYER_ID);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const res = await fetch(apiUrl("/api/game/create"), { method: "POST" });
      if (!res.ok) throw new Error("Failed to create game");
      const data = await res.json();
      const gameId = data.game_id;

      localStorage.setItem(LS_GAME_ID, gameId);
      localStorage.setItem(LS_PLAYER_ID, "1");
      sessionStorage.setItem(LS_GAME_ID, gameId);
      sessionStorage.setItem(LS_PLAYER_ID, "1");

      navigate(`/game/${gameId}`);
    } catch {
      toast.error("Failed to create game");
      setCreating(false);
    }
  };

  const handleRejoin = () => {
    if (activeGameId) {
      const savedPlayerId = localStorage.getItem(LS_PLAYER_ID);
      if (savedPlayerId) {
        sessionStorage.setItem(LS_GAME_ID, activeGameId);
        sessionStorage.setItem(LS_PLAYER_ID, savedPlayerId);
      }
      navigate(`/game/${activeGameId}`);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-8 px-4 relative">
      {/* Background image */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/44322476-90df-4ccb-b6a1-2424c71a7762.jpeg')" }}
      />
      <div className="absolute inset-0 bg-black/50" />
      <button
        onClick={handleToggleMute}
        className="absolute top-6 right-6 z-10 p-3 rounded-full bg-card/80 text-muted hover:text-text transition-colors cursor-pointer"
        aria-label={muted ? "Unmute music" : "Mute music"}
      >
        {muted ? (
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 5L6 9H2v6h4l5 4V5z"/>
            <line x1="23" y1="9" x2="17" y2="15"/>
            <line x1="17" y1="9" x2="23" y2="15"/>
          </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
          </svg>
        )}
      </button>

      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="text-center relative z-10"
      >
        <h1 className="text-6xl font-bold text-accent mb-2">Jutsu</h1>
        <p className="text-muted text-lg">Naruto Hand-Sign Battle</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="flex flex-col gap-4 items-center relative z-10"
      >
        {loading ? (
          <div className="text-muted">Loading...</div>
        ) : activeGameId ? (
          <>
            <button
              onClick={handleRejoin}
              className="px-8 py-4 rounded-xl font-semibold text-lg bg-gradient-to-b from-leaf to-leaf-light text-white shadow-lg shadow-leaf/20 hover:shadow-leaf/40 transition-shadow cursor-pointer"
            >
              Return to Game
            </button>
            <button
              onClick={handleCreate}
              disabled={creating}
              className="px-6 py-3 rounded-xl font-semibold bg-gradient-to-b from-accent to-accent-dark text-white opacity-80 hover:opacity-100 transition-opacity cursor-pointer disabled:opacity-50"
            >
              {creating ? "Creating..." : "Create New Game"}
            </button>
          </>
        ) : (
          <button
            onClick={handleCreate}
            disabled={creating}
            className="px-8 py-4 rounded-xl font-semibold text-lg bg-gradient-to-b from-accent to-accent-dark text-white shadow-lg shadow-accent/20 hover:shadow-accent/40 transition-shadow cursor-pointer disabled:opacity-50"
          >
            {creating ? "Creating..." : "Create Game"}
          </button>
        )}
      </motion.div>
    </div>
  );
}
