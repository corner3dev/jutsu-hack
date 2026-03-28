import { useEffect, useRef, useState } from "react";
import { useStore } from "@/stores";
import type { GameState, PlayerState, PendingJutsu } from "@/types";
import { wsUrl } from "@/config";

/**
 * Maps the current backend broadcast format to the frontend GameState type.
 * The backend is turn-based (single phase/pending); the frontend types model
 * per-player state. This mapper bridges the gap until the backend evolves.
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

const RECONNECT_DELAY = 2000;

export function useGameWebSocket(gameId: string | null, playerId: 1 | 2 | null = null) {
  const wsRef = useRef<WebSocket | null>(null);
  const [closeCode, setCloseCode] = useState<number | null>(null);

  const setGameState = useStore((s) => s.setGameState);
  const setWsConnected = useStore((s) => s.setWsConnected);
  const setLocalPlayerState = useStore((s) => s.setLocalPlayerState);
  const setOpponentState = useStore((s) => s.setOpponentState);
  const setPendingJutsu = useStore((s) => s.setPendingJutsu);
  const setValidatedCount = useStore((s) => s.setValidatedCount);
  const clearCasting = useStore((s) => s.clearCasting);

  useEffect(() => {
    if (!gameId) return;

    let reconnectTimer: ReturnType<typeof setTimeout>;
    let disposed = false;

    function connect() {
      if (disposed) return;

      const playerSuffix = playerId ? `/${playerId}` : "";
      const ws = new WebSocket(wsUrl(`/ws/game/${gameId}${playerSuffix}`));
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setCloseCode(null);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "game_state") {
            const state = mapBackendPayload(msg.payload);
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
          }
        } catch {
          // ignore unparseable messages
        }
      };

      ws.onclose = (event) => {
        setWsConnected(false);
        wsRef.current = null;
        setCloseCode(event.code);

        // Reconnect unless game not found or intentionally disposed
        if (!disposed && event.code !== 4404) {
          reconnectTimer = setTimeout(connect, RECONNECT_DELAY);
        }
      };
    }

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [
    gameId,
    playerId,
    setGameState,
    setWsConnected,
    setLocalPlayerState,
    setOpponentState,
    setPendingJutsu,
    setValidatedCount,
    clearCasting,
  ]);

  return { wsRef, closeCode };
}
