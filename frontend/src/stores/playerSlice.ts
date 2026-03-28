import type { StateCreator } from "zustand";
import type { PlayerState } from "@/types";

export interface PlayerSlice {
  localPlayerState: PlayerState;
  opponentState: PlayerState;

  setLocalPlayerState: (state: PlayerState) => void;
  setOpponentState: (state: PlayerState) => void;
}

export const createPlayerSlice: StateCreator<PlayerSlice, [], [], PlayerSlice> = (set) => ({
  localPlayerState: "idle",
  opponentState: "idle",

  setLocalPlayerState: (state) => set({ localPlayerState: state }),
  setOpponentState: (state) => set({ opponentState: state }),
});
