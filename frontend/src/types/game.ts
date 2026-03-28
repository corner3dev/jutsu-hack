/** Player state as driven by the backend */
export type PlayerState = "idle" | "casting" | "chakra_boost";

/** Stats for a single player within a game */
export interface PlayerStats {
  hp: number;
  chakra: number;
  state: PlayerState;
}

/** Available spell animation types */
export type SpellAnimation = "fire" | "water" | "lightning" | "earth" | "wind" | "shadow";

/** A pending jutsu cast (hand sign sequence in progress) */
export interface PendingJutsu {
  jutsu_name: string;
  description?: string;
  hand_signs: string[];
  validated_count: number;
  total_signs: number;
  creativity_score?: number;
  animation?: SpellAnimation;
}

/** Full game state as received from the backend */
export interface GameState {
  game_id: string;
  phase: "waiting" | "active" | "finished";
  player1: PlayerStats;
  player2: PlayerStats;
  player1_pending: PendingJutsu | null;
  player2_pending: PendingJutsu | null;
  winner: 1 | 2 | null;
  connected_players: number[];
}
