import type { StateCreator } from "zustand";
import type { SpellAnimation } from "@/types/game";

export interface CastingSlice {
  pendingJutsuName: string | null;
  handSigns: string[];
  validatedCount: number;
  totalSigns: number;
  spellAnimation: SpellAnimation | null;

  setPendingJutsu: (name: string, signs: string[], total: number, animation?: SpellAnimation) => void;
  setValidatedCount: (count: number) => void;
  clearCasting: () => void;
}

export const createCastingSlice: StateCreator<CastingSlice, [], [], CastingSlice> = (set) => ({
  pendingJutsuName: null,
  handSigns: [],
  validatedCount: 0,
  totalSigns: 0,
  spellAnimation: null,

  setPendingJutsu: (name, signs, total, animation) =>
    set({ pendingJutsuName: name, handSigns: signs, totalSigns: total, validatedCount: 0, spellAnimation: animation ?? null }),
  setValidatedCount: (count) => set({ validatedCount: count }),
  clearCasting: () =>
    set({ pendingJutsuName: null, handSigns: [], validatedCount: 0, totalSigns: 0, spellAnimation: null }),
});
