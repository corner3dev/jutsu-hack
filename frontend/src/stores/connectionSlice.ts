import type { StateCreator } from "zustand";

export interface ConnectionSlice {
  wsConnected: boolean;
  geminiConnected: boolean;

  setWsConnected: (connected: boolean) => void;
  setGeminiConnected: (connected: boolean) => void;
}

export const createConnectionSlice: StateCreator<ConnectionSlice, [], [], ConnectionSlice> = (
  set,
) => ({
  wsConnected: false,
  geminiConnected: false,

  setWsConnected: (connected) => set({ wsConnected: connected }),
  setGeminiConnected: (connected) => set({ geminiConnected: connected }),
});
