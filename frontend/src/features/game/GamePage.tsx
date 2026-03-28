import { useEffect, useRef, useCallback, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { useStore } from "@/stores";
import { useGamePolling } from "@/hooks/useGamePolling";
import { useGeminiLive } from "@/hooks/useGeminiLive";
import { useMediaPermissions } from "@/hooks/useMediaPermissions";
import { useFishjam } from "@/hooks/useFishjam";
import PlayerSide from "./PlayerSide";
import GameOverOverlay from "./GameOverOverlay";
import WaveformVisualizer from "@/features/audio/WaveformVisualizer";
import CastingOverlay from "@/features/casting/CastingOverlay";
import SpellAnimation from "@/features/casting/SpellAnimation";
import { apiUrl } from "@/config";
import type { SpellAnimation as SpellAnimationType } from "@/types/game";

const LS_GAME_ID = "justsu_game_id";
const LS_PLAYER_ID = "justsu_player_id";

const VALIDATE_INTERVAL = 1500; // ms between sign validation attempts

export default function GamePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tabIdRef = useRef<string>(crypto.randomUUID());
  const [activeAnimation, setActiveAnimation] = useState<SpellAnimationType | null>(null);

  const gameId = useStore((s) => s.gameId);
  const playerId = useStore((s) => s.playerId);
  const gameState = useStore((s) => s.gameState);
  const localStream = useStore((s) => s.localStream);
  const opponentStream = useStore((s) => s.opponentStream);
  const opponentFrame = useStore((s) => s.opponentFrame);
  const setGameId = useStore((s) => s.setGameId);
  const setPlayerId = useStore((s) => s.setPlayerId);

  // Initialize gameId from route param
  useEffect(() => {
    if (id && id !== gameId) setGameId(id);
  }, [id, gameId, setGameId]);

  // Assign playerId per tab (sessionStorage) or default to player 2 (joiner).
  // localStorage is shared across tabs and can cause both tabs to become the same player.
  useEffect(() => {
    if (!id || playerId) return;

    const savedGameId = sessionStorage.getItem(LS_GAME_ID);
    const savedPlayerId = sessionStorage.getItem(LS_PLAYER_ID);

    if (savedGameId === id && savedPlayerId) {
      // Rejoin as the same player
      setPlayerId(Number(savedPlayerId) as 1 | 2);
    } else {
      // New joiner — assign as player 2
      sessionStorage.setItem(LS_GAME_ID, id);
      sessionStorage.setItem(LS_PLAYER_ID, "2");
      setPlayerId(2);
    }
  }, [id, playerId, setPlayerId]);

  // Guard against duplicate tabs claiming the same player id.
  // If a conflict is detected, deterministically flip one tab to the other player.
  useEffect(() => {
    if (!id || !playerId) return;

    const channel = new BroadcastChannel(`justsu-game-${id}`);
    const tabId = tabIdRef.current;

    const announce = () => {
      channel.postMessage({ type: "claim", tabId, playerId });
    };

    channel.onmessage = (event) => {
      const msg = event.data as { type?: string; tabId?: string; playerId?: 1 | 2 };
      if (msg.type !== "claim" || !msg.tabId || msg.tabId === tabId || !msg.playerId) return;
      if (msg.playerId !== playerId) return;

      // Higher tab id yields to avoid both tabs flipping.
      if (tabId > msg.tabId) {
        const nextPlayerId: 1 | 2 = playerId === 1 ? 2 : 1;
        sessionStorage.setItem(LS_GAME_ID, id);
        sessionStorage.setItem(LS_PLAYER_ID, String(nextPlayerId));
        setPlayerId(nextPlayerId);
      } else {
        announce();
      }
    };

    announce();
    const timer = setInterval(announce, 2000);

    return () => {
      clearInterval(timer);
      channel.close();
    };
  }, [id, playerId, setPlayerId]);

  // Core hooks
  const { connect: connectGemini, disconnect: disconnectGemini, isConnected: geminiConnected } = useGeminiLive();
  const { notFound } = useGamePolling(id ?? null, playerId);
  useMediaPermissions();
  useFishjam(id ?? null, playerId);

  // Game-not-found redirect
  useEffect(() => {
    if (notFound) {
      toast.error("Game not found");
      navigate("/", { replace: true });
    }
  }, [notFound, navigate]);

  const localState = useStore((s) => s.localPlayerState);

  const canCast =
    gameState?.phase === "active" &&
    localState === "idle" &&
    !geminiConnected;

  // Auto-connect Gemini when active and idle
  useEffect(() => {
    if (canCast && id && playerId) {
      connectGemini(id, playerId);
    }
  }, [canCast, id, playerId, connectGemini]);

  // Disconnect Gemini when game finishes
  useEffect(() => {
    if (gameState?.phase === "finished") {
      disconnectGemini();
    }
  }, [gameState?.phase, disconnectGemini]);

  // Disconnect on unmount
  useEffect(() => {
    return () => disconnectGemini();
  }, [disconnectGemini]);

  // Debug: log game state changes
  // useEffect(() => {
  //   console.log("[GameState]", {
  //     phase: gameState?.phase,
  //     playerId,
  //     localState,
  //     canCast,
  //     geminiConnected,
  //     connected_players: gameState?.connected_players,
  //     p1: gameState?.player1,
  //     p2: gameState?.player2,
  //   });
  // }, [gameState, playerId, localState, canCast, geminiConnected]);

  // Frame capture for sign validation during casting
  const validationRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const captureAndValidate = useCallback(async () => {
    if (!localStream || !id || !playerId) return;

    // Create a temporary canvas to capture the current frame
    const video = document.createElement("video");
    video.srcObject = localStream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    if (video.readyState < 2) {
      video.pause();
      video.srcObject = null;
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(video, 0, 0, 320, 240);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    const base64 = dataUrl.split(",")[1];

    video.pause();
    video.srcObject = null;

    try {
      const res = await fetch(apiUrl("/api/validate-sign"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game_id: id,
          player_id: playerId,
          image: base64,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.complete) {
          // All signs validated — play spell animation, then resolve
          const anim = useStore.getState().spellAnimation ?? "fire";
          setActiveAnimation(anim);
        }
      }
    } catch {
      // validation failures are non-fatal
    }
  }, [localStream, id, playerId]);

  useEffect(() => {
    if (localState === "casting") {
      validationRef.current = setInterval(captureAndValidate, VALIDATE_INTERVAL);
    } else {
      clearInterval(validationRef.current);
    }
    return () => clearInterval(validationRef.current);
  }, [localState, captureAndValidate]);

  // Resolve turn after spell animation completes
  const resolveAfterAnimation = useCallback(() => {
    setActiveAnimation(null);
    if (!id || !playerId) return;
    fetch(apiUrl("/api/resolve-turn"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        game_id: id,
        player_id: playerId,
        success: true,
      }),
    }).catch(() => {});
  }, [id, playerId]);

  // Derive per-player data
  const localStats = playerId === 1 ? gameState?.player1 : gameState?.player2 ?? null;
  const opponentStats = playerId === 1 ? gameState?.player2 : gameState?.player1 ?? null;
  const localPending = playerId === 1 ? gameState?.player1_pending : gameState?.player2_pending ?? null;
  const opponentPending = playerId === 1 ? gameState?.player2_pending : gameState?.player1_pending ?? null;
  const opponentSource = opponentStream ?? opponentFrame;

  const phase = gameState?.phase;
  const winner = gameState?.winner;

  return (
    <div className="relative flex flex-col h-screen w-screen overflow-hidden bg-bg">
      {/* Game over overlay */}
      <AnimatePresence>
        {phase === "finished" && winner != null && (
          <GameOverOverlay
            won={winner === playerId}
            localStats={localStats ?? null}
            opponentStats={opponentStats ?? null}
          />
        )}
      </AnimatePresence>

      {/* Spell animation overlay — plays when casting completes */}
      <AnimatePresence>
        {activeAnimation && (
          <SpellAnimation animation={activeAnimation} onComplete={resolveAfterAnimation} />
        )}
      </AnimatePresence>

      {/* Casting overlay — local player only */}
      <AnimatePresence>
        {localState === "casting" && !activeAnimation && <CastingOverlay />}
      </AnimatePresence>

      {/* Waiting overlay */}
      {phase === "waiting" && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-bg/80 backdrop-blur-sm">
          <div className="text-center">
            <p className="text-xl font-bold text-text mb-2">Waiting for opponent...</p>
            <p className="text-sm text-muted">Share this link to invite a player</p>
            <p className="text-xs text-accent mt-2 select-all font-mono">
              {window.location.href}
            </p>
          </div>
        </div>
      )}

      {/* Gemini listening indicator */}
      {geminiConnected && localState === "idle" && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30">
          <div className="px-6 py-3 bg-accent/20 text-accent font-bold rounded-lg text-lg border border-accent/50 animate-pulse">
            Listening... speak your jutsu!
          </div>
        </div>
      )}

      {/* Top: Both cameras side by side */}
      <div className="flex flex-1 min-h-0">
        <PlayerSide
          side="local"
          source={localStream}
          stats={localStats ?? null}
          pending={localPending ?? null}
          playerLabel={playerId ? `Player ${playerId}` : "You"}
          playerId={playerId || 1}
        />
        <PlayerSide
          side="opponent"
          source={opponentSource}
          stats={opponentStats ?? null}
          pending={opponentPending ?? null}
          playerLabel={playerId === 1 ? "Player 2" : "Player 1"}
          playerId={playerId === 1 ? 2 : 1}
        />
      </div>

      {/* Bottom: Waveform */}
      <div className="flex items-center justify-center px-4 py-2 shrink-0">
        <div className="w-1/4">
          <WaveformVisualizer />
        </div>
      </div>
    </div>
  );
}
