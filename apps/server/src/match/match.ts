import type { BoardConfig } from '@minesweeper/engine';
import type { FinishedGameView, LiveGameView } from '@minesweeper/protocol';
import { MatchError } from './errors.js';
import { Roster } from './roster.js';
import { LobbyState } from './states/lobby-state.js';
import type { MatchContext, MatchData, MatchState } from './states/match-state.js';
import type {
  CommandOutcome,
  LobbyPlayer,
  MatchAction,
  MatchEvent,
  MatchListener,
  MatchOptions,
  MatchPlayer,
  MatchResult,
  MatchStateName,
} from './types.js';

const DEFAULT_COUNTDOWN_MS = 3000;

/**
 * One race between two players: the server's model of it, with no sockets in it. It is a State pattern
 * (`LobbyState`, `CountdownState`, `PlayingState`, `FinishedState`; spec 4.4) and every operation goes to the
 * current state, which does what is legal and refuses the rest with a `MatchError`.
 *
 * **One round (D-03, ADR-010).** A match is a single round. Best-of-N, if it comes, is a `MatchRules` value
 * added later (M8-T06) and does not change `RaceMode.decide`, which decides one round.
 *
 * **When it ends (ADR-017).** The first win ends the match at once and the other run is a did-not-finish by
 * its progress; with no winner it ends when both runs are over. There is no timeout (M6, M9).
 *
 * **What may leave it (D-14).** Commands answer with events that have no mine index; `liveView` has no layout
 * at any status; `finalView` and `result` exist only after the end, and then for both players at once.
 *
 * @example
 * ```ts
 * const match = new Match({ code: 'K7M2QX', mode: new RaceMode('beginner'), seed: 42, clock, timers });
 * match.join({ id: 'a' });
 * match.join({ id: 'b' });
 * match.ready('a');
 * match.ready('b'); // the countdown starts; `match.state` is 'countdown'
 * ```
 */
export class Match {
  /** The join code of this match. */
  readonly code: string;

  readonly #context: MatchContext;
  readonly #data: MatchData = {
    startsAtServerMs: undefined,
    startedAtServerMs: undefined,
    result: undefined,
  };
  readonly #listeners: MatchListener[] = [];
  readonly #roster = new Roster();
  #state: MatchState;
  #disposed = false;

  /** Makes a match in the lobby. Throws `RangeError` for a countdown that is not a positive whole number. */
  constructor(options: MatchOptions) {
    const countdownMs = options.countdownMs ?? DEFAULT_COUNTDOWN_MS;
    if (!Number.isSafeInteger(countdownMs) || countdownMs <= 0) {
      throw new RangeError(
        `countdownMs: expected a positive whole number, got ${String(countdownMs)}`,
      );
    }
    this.code = options.code;
    this.#context = {
      code: options.code,
      mode: options.mode,
      seed: options.seed,
      clock: options.clock,
      timers: options.timers,
      countdownMs,
      roster: this.#roster,
      data: this.#data,
      transition: (next) => {
        this.#state.exit();
        this.#state = next;
        next.enter();
      },
      emit: (event) => {
        this.#emit(event);
      },
    };
    this.#state = new LobbyState(this.#context);
  }

  /** Which state the match is in. */
  get state(): MatchStateName {
    return this.#state.name;
  }

  /** The board of this match. */
  get config(): BoardConfig {
    return this.#context.mode.boardConfig();
  }

  /** Who is in the match and who is ready, in join order. A frozen copy. */
  get players(): readonly LobbyPlayer[] {
    return this.#roster.snapshot();
  }

  /** The start signal, once the countdown has begun. */
  get startsAtServerMs(): number | undefined {
    return this.#data.startsAtServerMs;
  }

  /** The time that every command's `t` counts from, once play has begun. */
  get startedAtServerMs(): number | undefined {
    return this.#data.startedAtServerMs;
  }

  /** The final result. Throws `MatchError` (`illegal-state`) before the match has ended (D-14). */
  get result(): MatchResult {
    const { result } = this.#data;
    if (result === undefined || this.#state.name !== 'finished') {
      throw new MatchError(
        'illegal-state',
        `match ${this.code}: there is no result before the end`,
      );
    }
    return result;
  }

  /** A player joins. Throws `MatchError`: `match-full`, `already-joined`, or `illegal-state` after disposal. */
  join(player: MatchPlayer): void {
    this.#assertOpen();
    this.#state.join(player);
  }

  /** A player is ready. Both ready starts the countdown. */
  ready(playerId: string): void {
    this.#assertOpen();
    this.#state.ready(playerId);
  }

  /**
   * Stamps a player's command with the server's time and applies it to that player's game. The time is the
   * match clock's difference from the start signal and never the caller's.
   *
   * @returns what the command did, in a shape that is safe to send to the player.
   * @throws `MatchError`: `illegal-state` (not playing), `unknown-player`, `run-over`, `bad-command`.
   */
  apply(playerId: string, action: MatchAction): CommandOutcome {
    this.#assertOpen();
    return this.#state.apply(playerId, action);
  }

  /** A player's own view with no layout in it, at any status. Only once the games exist. */
  liveView(playerId: string): LiveGameView {
    return this.#state.liveView(playerId);
  }

  /** How many safe cells a player has revealed. Only once the games exist. */
  progressOf(playerId: string): number {
    return this.#state.progressOf(playerId);
  }

  /**
   * A player's final view, with the layout and, for a player who hit a mine, the exploded mine. Throws
   * `MatchError` (`illegal-state`) until the match has ended (D-14, ADR-017, ADR-018).
   */
  finalView(playerId: string): FinishedGameView {
    return this.#state.finalView(playerId);
  }

  /**
   * Listens to the match. Returns the function that stops listening. A listener must not throw: if it does,
   * the others still hear the event and the first error is rethrown afterwards, as in the engine.
   */
  subscribe(listener: MatchListener): () => void {
    this.#listeners.push(listener);
    return () => {
      const at = this.#listeners.indexOf(listener);
      if (at >= 0) this.#listeners.splice(at, 1);
    };
  }

  /**
   * Cancels every timer and makes the match refuse joins, readies and commands. Safe to call twice. The
   * match stays readable, so a caller can still look at what it was.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#state.exit();
  }

  #assertOpen(): void {
    if (this.#disposed) {
      throw new MatchError('illegal-state', `match ${this.code}: the match has been removed`);
    }
  }

  #emit(event: MatchEvent): void {
    let firstError: unknown;
    let failed = false;
    for (const listener of [...this.#listeners]) {
      try {
        listener(event);
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
      }
    }
    if (failed) throw firstError;
  }
}
