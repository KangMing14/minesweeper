import type { FinishedGameView, LiveGameView } from '@minesweeper/protocol';
import type { GameMode } from '@minesweeper/engine';
import type { ServerClock, Timers } from '../clock.js';
import { MatchError } from '../errors.js';
import type { Roster } from '../roster.js';
import type {
  CommandOutcome,
  MatchAction,
  MatchEvent,
  MatchPlayer,
  MatchResult,
  MatchStateName,
} from '../types.js';

/**
 * One state of a match (State pattern, spec 4.8). `Match` forwards every operation to its current state; a
 * state does what is legal in it and refuses the rest with a `MatchError`. `LobbyState`, `CountdownState`,
 * `PlayingState` and `FinishedState` implement it; the disconnect state of M6 will too.
 */
export interface MatchState {
  /** Which state this is. */
  readonly name: MatchStateName;
  /** Called by `Match` when this state becomes the current one: sets timers, creates games, tells listeners. */
  enter(): void;
  /** Called by `Match` when the state stops being current, or when the match is disposed: cancels timers. */
  exit(): void;
  /** A player joins. */
  join(player: MatchPlayer): void;
  /** A player says they are ready. */
  ready(playerId: string): void;
  /** A player's command, stamped and applied. */
  apply(playerId: string, action: MatchAction): CommandOutcome;
  /** A player's own view with no layout in it. */
  liveView(playerId: string): LiveGameView;
  /** A player's final view, with the layout. Only once the match has ended (D-14). */
  finalView(playerId: string): FinishedGameView;
  /** How many safe cells a player has revealed. */
  progressOf(playerId: string): number;
}

/** What the match knows that the states change and `Match` reads. Mutable on purpose; only states write it. */
export interface MatchData {
  /** The start signal, set when the countdown begins. */
  startsAtServerMs: number | undefined;
  /** The time that `t` counts from, set when play begins. */
  startedAtServerMs: number | undefined;
  /** Set once, when the match ends. */
  result: MatchResult | undefined;
}

/** What `Match` gives its states. A state reaches the match only through this. */
export interface MatchContext {
  /** The join code, for messages. */
  readonly code: string;
  /** The rules of the race. */
  readonly mode: GameMode;
  /** The seed of the board. Never leaves the server. */
  readonly seed: number;
  /** The server clock. */
  readonly clock: ServerClock;
  /** The timer facility. */
  readonly timers: Timers;
  /** The length of the countdown. */
  readonly countdownMs: number;
  /** Who is in the match. */
  readonly roster: Roster;
  /** What the states have recorded. */
  readonly data: MatchData;
  /** Makes `next` the current state: the old one exits, then the new one enters. */
  transition(next: MatchState): void;
  /** Tells the match's listeners. */
  emit(event: MatchEvent): void;
}

/**
 * The state that refuses everything. A real state extends it and overrides what is legal there, so an
 * operation that a state forgot is refused and never silently accepted.
 */
export abstract class BaseState implements MatchState {
  abstract readonly name: MatchStateName;

  protected constructor(protected readonly ctx: MatchContext) {}

  enter(): void {}

  exit(): void {}

  join(player: MatchPlayer): void {
    // Past the lobby the match is full, so a stranger is "full" and someone already in is a duplicate.
    if (this.ctx.roster.has(player.id)) {
      throw new MatchError('already-joined', `match ${this.ctx.code}: player is already in`);
    }
    throw new MatchError('match-full', `match ${this.ctx.code}: no room for another player`);
  }

  ready(playerId: string): void {
    void playerId; // the arguments exist so that a state can override with the same signature
    throw this.illegal('ready');
  }

  apply(playerId: string, action: MatchAction): CommandOutcome {
    void playerId;
    void action;
    throw this.illegal('a command');
  }

  liveView(playerId: string): LiveGameView {
    void playerId;
    throw this.illegal('a view');
  }

  finalView(playerId: string): FinishedGameView {
    void playerId;
    throw this.illegal('the final view');
  }

  progressOf(playerId: string): number {
    void playerId;
    throw this.illegal('progress');
  }

  /** An error for an operation that this state does not allow. */
  protected illegal(what: string): MatchError {
    return new MatchError(
      'illegal-state',
      `match ${this.ctx.code}: ${what} is not allowed while ${this.name}`,
    );
  }
}
