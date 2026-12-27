import type { GameAction, GameState } from "@siamsetthi/rules";

/** Every snapshot carries the host's clock so a phone with a skewed clock still shows the right countdown. */
export interface Snapshot {
  state: GameState;
  now: number;
}

export interface ServerToClientEvents {
  roomCreated: (payload: Snapshot & { roomCode: string; hostKey: string }) => void;
  roomState: (payload: Snapshot) => void;
  joined: (payload: Snapshot & { playerId: string; seatKey: string; roomCode: string }) => void;
  errorMessage: (message: string) => void;
}

export interface NewPlayer {
  name: string;
  token: string;
  color: string;
  avatar: string;
}

type InRoom<T = object> = { roomCode: string } & T;

export interface ClientToServerEvents {
  createRoom: () => void;
  joinRoom: (payload: InRoom<NewPlayer>) => void;
  /** Re-attach an existing player (after a phone refresh / sleep). Works mid-game. */
  rejoinRoom: (payload: InRoom<{ playerId: string; seatKey: string }>) => void;
  /** Give up the seat: frees it in the lobby, hands it to a bot mid-game. */
  leaveRoom: (payload: InRoom) => void;
  /** TV re-attaches to its existing room after a reconnect / reload (does NOT create a new room). */
  resumeRoom: (payload: InRoom<{ hostKey: string }>) => void;
  hostStartGame: (payload: InRoom) => void;
  hostResetGame: (payload: InRoom) => void;
  hostAddBot: (payload: InRoom) => void;
  /** Remove the most recently added AI player from the lobby. */
  hostRemoveBot: (payload: InRoom) => void;
  /** Seat a player who plays on the TV itself with the remote. */
  hostAddLocal: (payload: InRoom<NewPlayer>) => void;
  hostRemovePlayer: (payload: InRoom<{ playerId: string }>) => void;
  /** 0 = play until only one player is left. Lobby only. */
  hostSetRounds: (payload: InRoom<{ maxRounds: number }>) => void;
  /** How fast the TV performs (1 = normal). The engine waits for the show before moving on. */
  hostSetPace: (payload: InRoom<{ pace: number }>) => void;
  playerAction: (payload: InRoom<{ playerId: string; action: GameAction }>) => void;
}

export type ServerEvent = keyof ServerToClientEvents;
export type ClientEvent = keyof ClientToServerEvents;
export type ServerPayload<E extends ServerEvent> = Parameters<ServerToClientEvents[E]>[0];
export type ClientPayload<E extends ClientEvent> = Parameters<ClientToServerEvents[E]>[0];

/** Sent as an errorMessage when the TV tries to resume a room that no longer exists. */
export const ROOM_GONE = "ROOM_GONE";

export const MAX_PLAYERS = 6;
