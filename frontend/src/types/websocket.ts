import type { GameState } from "./game";

/** Inbound WebSocket message types from the backend */
export type ServerMessage = GameStateMessage;

export interface GameStateMessage {
  type: "game_state";
  payload: GameState;
}

/** Outbound WebSocket message types (future use) */
export type ClientMessage = VideoFrameMessage;

export interface VideoFrameMessage {
  type: "video_frame";
  data: string; // base64 encoded frame
}
