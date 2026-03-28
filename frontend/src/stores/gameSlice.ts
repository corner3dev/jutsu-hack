import type { StateCreator } from "zustand";
import type { GameState } from "@/types";

export interface GameSlice {
  gameId: string | null;
  playerId: 1 | 2 | null;
  gameState: GameState | null;

  setGameId: (id: string | null) => void;
  setPlayerId: (id: 1 | 2) => void;
  setGameState: (state: GameState) => void;
  clearGame: () => void;
}

export const createGameSlice: StateCreator<GameSlice, [], [], GameSlice> = (set) => ({
  gameId: null,
  playerId: null,
  gameState: null,

  setGameId: (id) => set({ gameId: id }),
  setPlayerId: (id) => set({ playerId: id }),
  setGameState: (state) => set({ gameState: state }),
  clearGame: () => set({ gameId: null, playerId: null, gameState: null }),
});
