import type { GameState, Rules } from '../game/engine.js';

export interface SeatView {
  name: string;
  kind: 'human' | 'bot';
  online: boolean;
}

/** What the server sends each player: their own hand only. */
export interface RoomView {
  code: string;
  version: number;
  me: number;
  hostSeat: number;
  seats: SeatView[];
  rules: Rules;
  game: GameState | null;
}
