import { create } from "zustand";
import { createGameSlice, type GameSlice } from "./gameSlice";
import { createPlayerSlice, type PlayerSlice } from "./playerSlice";
import { createMediaSlice, type MediaSlice } from "./mediaSlice";
import { createCastingSlice, type CastingSlice } from "./castingSlice";
import { createConnectionSlice, type ConnectionSlice } from "./connectionSlice";

export type AppStore = GameSlice & PlayerSlice & MediaSlice & CastingSlice & ConnectionSlice;

export const useStore = create<AppStore>()((...a) => ({
  ...createGameSlice(...a),
  ...createPlayerSlice(...a),
  ...createMediaSlice(...a),
  ...createCastingSlice(...a),
  ...createConnectionSlice(...a),
}));
