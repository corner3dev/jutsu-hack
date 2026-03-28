import { useEffect, useRef, useState } from "react";
import { useStore } from "@/stores";
import type { GameState, PlayerState, PendingJutsu } from "@/types";
import { apiUrl } from "@/config";

/**
 * Maps the backend's turn-based format to the frontend GameState type.
 * Identical to the mapper previously in useGameWebSocket.
 */
function mapBackendPayload(raw: Record<string, unknown>): GameState {
  const r = raw as {
    game_id: string;
    current_turn?: number;
    phase?: string;
    player1: { hp: number; chakra: number; state?: PlayerState };
    player2: { hp: number; chakra: number; state?: PlayerState };
    player1_pending?: PendingJutsu | null;
    player2_pending?: PendingJutsu | null;
    pending?: PendingJutsu | null;
    winner: number | null;
    connected_players: number[];
  };

  // If backend already sends per-player state, use it directly
  if (r.player1.state && r.player2.state && "player1_pending" in r) {
    return r as unknown as GameState;
  }

  // Otherwise map from turn-based format
  const gamePhase: GameState["phase"] =
    r.winner != null
      ? "finished"
      : r.phase === "waiting"
        ? "waiting"
        : "active";

  const p1State: PlayerState =
    r.player1.state ?? (r.player1_pending ? "casting" : "idle");
  const p2State: PlayerState =
    r.player2.state ?? (r.player2_pending ? "casting" : "idle");

  return {
    game_id: r.game_id,
    phase: gamePhase,
    player1: { hp: r.player1.hp, chakra: r.player1.chakra, state: p1State },
    player2: { hp: r.player2.hp, chakra: r.player2.chakra, state: p2State },
    player1_pending: r.player1_pending ?? null,
    player2_pending: r.player2_pending ?? null,
    winner: r.winner as 1 | 2 | null,
    connected_players: r.connected_players ?? [],
  };
}

const POLL_INTERVAL = 1000;

/**
 * Polls GET /api/game/{id}/state every 50 ms to keep game state in sync.
 * Replaces the WebSocket-based approach with simple HTTP polling.
 */
export function useGamePolling(gameId: string | null, playerId: 1 | 2 | null = null) {
  const [notFound, setNotFound] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setGameState = useStore((s) => s.setGameState);
  const setLocalPlayerState = useStore((s) => s.setLocalPlayerState);
  const setOpponentState = useStore((s) => s.setOpponentState);
  const setPendingJutsu = useStore((s) => s.setPendingJutsu);
  const setValidatedCount = useStore((s) => s.setValidatedCount);
  const clearCasting = useStore((s) => s.clearCasting);

  useEffect(() => {
    if (!gameId) return;

    let disposed = false;

    async function poll() {
      if (disposed) return;
      try {
        const qs = playerId ? `?player_id=${playerId}` : "";
        const res = await fetch(apiUrl(`/api/game/${gameId}/state${qs}`));
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok || disposed) return;

        const raw = await res.json();
        const state = mapBackendPayload(raw);
        setGameState(state);

        // Sync derived slices
        const pid = useStore.getState().playerId;
        if (pid) {
          const local = pid === 1 ? state.player1 : state.player2;
          const opponent = pid === 1 ? state.player2 : state.player1;
          setLocalPlayerState(local.state);
          setOpponentState(opponent.state);

          const localPending =
            pid === 1 ? state.player1_pending : state.player2_pending;
          if (localPending) {
            setPendingJutsu(
              localPending.jutsu_name,
              localPending.hand_signs,
              localPending.total_signs,
              localPending.animation,
            );
            setValidatedCount(localPending.validated_count);
          } else {
            clearCasting();
          }
        }
      } catch {
        // network error — retry on next tick
      }
      if (!disposed) {
        timerRef.current = setTimeout(poll, POLL_INTERVAL);
      }
    }

    poll();

    return () => {
      disposed = true;
      clearTimeout(timerRef.current);
    };
  }, [
    gameId,
    playerId,
    setGameState,
    setLocalPlayerState,
    setOpponentState,
    setPendingJutsu,
    setValidatedCount,
    clearCasting,
  ]);

  return { notFound };
}
