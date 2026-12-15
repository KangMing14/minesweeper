import type { Command, GameMode, MatchOutcome, PlayerResult } from '@minesweeper/engine';
import type { DeltaEvent } from '@minesweeper/protocol';
import type { ServerClock, Timers } from './clock.js';

/** The four states of a match (spec 4.4). Disconnect handling adds a fifth in M6. */
export type MatchStateName = 'lobby' | 'countdown' | 'playing' | 'finished';

/** Someone who joins a match. Only an id: who the id belongs to is the connection layer's business. */
export interface MatchPlayer {
  /** The player's id, unique within one match. */
  readonly id: string;
}

/** A player as the lobby shows them. The same shape as the protocol's `lobby` message. */
export interface LobbyPlayer {
  /** The player's id. */
  readonly id: string;
  /** Whether the player has said they are ready. */
  readonly ready: boolean;
}

/** What a player may ask for: a command without a time. The server stamps the time itself. */
export type MatchAction = Pick<Command, 'type' | 'index'>;

/** What one command did, as the connection layer needs it to answer (M5-T05). */
export interface CommandOutcome {
  /** The player who sent the command. */
  readonly playerId: string;
  /** The time the server stamped, in milliseconds since the start signal. */
  readonly t: number;
  /**
   * The engine's events with `mineIndex` already removed from a loss (D-14), so they may be sent to the
   * player as they are. Empty when the command changed nothing.
   */
  readonly events: readonly DeltaEvent[];
  /** How many safe cells this player has revealed now (the number the opponent is told). */
  readonly progress: number;
  /** True when this command ended the match. */
  readonly ended: boolean;
}

/** How a match ended: who won and both players' results, in join order. */
export interface MatchResult {
  /** The winner (an index into `results`) or a draw, and why. */
  readonly outcome: MatchOutcome;
  /** One result per player, in join order. A player who was cut off is a did-not-finish. */
  readonly results: readonly PlayerResult[];
  /** The server time at which the match ended. */
  readonly endedAtServerMs: number;
}

/** What a `Match` tells its listeners. The details are read from the match itself. */
export type MatchEvent =
  /** The set of players or their ready flags changed. */
  | { readonly type: 'lobby' }
  /** Both players are ready; the race starts at `startsAtServerMs`. */
  | { readonly type: 'countdown'; readonly startsAtServerMs: number }
  /** The countdown ran out and the games exist. */
  | { readonly type: 'started'; readonly startedAtServerMs: number }
  /** The match is over; the result is final for both players (D-14). */
  | { readonly type: 'finished'; readonly result: MatchResult };

/** A function that hears the events of a match. It must not throw. */
export type MatchListener = (event: MatchEvent) => void;

/** What a `Match` is made of. Everything that varies (time, seed, mode) is given, so tests control it. */
export interface MatchOptions {
  /** The join code. The match does not check its format; `MatchManager` makes it. */
  readonly code: string;
  /** The rules: a two-player race. Its preset is the board. */
  readonly mode: GameMode;
  /** The seed of the board, a uint32. It never leaves the server. */
  readonly seed: number;
  /** Where the match reads the time. */
  readonly clock: ServerClock;
  /** Where the match sets its countdown timer. */
  readonly timers: Timers;
  /** How long the countdown lasts, in milliseconds. Default 3000. */
  readonly countdownMs?: number;
}
