import type { StateCreator } from "zustand";

export interface MediaSlice {
  localStream: MediaStream | null;
  opponentStream: MediaStream | null;
  opponentFrame: string | null;
  micAnalyser: AnalyserNode | null;
  permissionsGranted: boolean;

  setLocalStream: (stream: MediaStream | null) => void;
  setOpponentStream: (stream: MediaStream | null) => void;
  setOpponentFrame: (frame: string | null) => void;
  setMicAnalyser: (analyser: AnalyserNode | null) => void;
  setPermissionsGranted: (granted: boolean) => void;
}

export const createMediaSlice: StateCreator<MediaSlice, [], [], MediaSlice> = (set) => ({
  localStream: null,
  opponentStream: null,
  opponentFrame: null,
  micAnalyser: null,
  permissionsGranted: false,

  setLocalStream: (stream) => set({ localStream: stream }),
  setOpponentStream: (stream) => set({ opponentStream: stream }),
  setOpponentFrame: (frame) => set({ opponentFrame: frame }),
  setMicAnalyser: (analyser) => set({ micAnalyser: analyser }),
  setPermissionsGranted: (granted) => set({ permissionsGranted: granted }),
});
