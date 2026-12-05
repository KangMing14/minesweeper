import type { Command } from '../command.js';
import { createGame } from '../create-game.js';
import type { Game } from '../game.js';
import { replay } from '../replay.js';
import type { ReplayLog } from '../replay.js';
import type { GameResult } from '../result.js';
import type { GameView } from '../view.js';

/**
 * A recorded run, played back as a stand-in opponent: the player's own earlier game, moving at the speed it
 * was played, on the same board.
 *
 * @remarks
 * The caller owns the clock. It asks `advanceTo(tMs)` with the time since the start signal, and the ghost
 * applies every logged command with `t <= tMs` and answers with its view of the board at that moment. Time
 * only moves forward: a smaller `tMs` than before changes nothing. Each command is applied once, as the
 * ghost passes it, so a call costs the commands it passes and not a replay from the start; `advanceTo` of
 * the same time twice hands out the same view object.
 *
 * The ghost plays on the board that `createGame(config, seed)` makes, the one the log was recorded on, so a
 * player who is given the same seed sees the same opening (ADR-002). Its game comes from the log and not from
 * a `GameMode`, so no mode has recorded its 3BV: `progress()` and a finished `result()` are available, and
 * the ghost does not score itself (the ghost race builds the `PlayerResult` it needs, M4-T05).
 *
 * **The view is the ghost's own game.** Like any `GameView` it shows no mine while the ghost game is going,
 * and the usual `exposedMines` once it has ended. The ghost race is local and has no opponent who could use
 * the layout (ADR-010), but the board the ghost played is the board the player is playing, so a screen that
 * draws the ghost's finished view must decide for itself whether to draw `exposedMines` (M4-T05).
 *
 * The constructor plays the whole log once to check it. A log that is malformed, or that holds a command the
 * game does not accept, is refused at once with `InvalidReplayError` and never fails halfway through a race.
 *
 * @example
 * ```ts
 * const live = createGame(PRESETS.beginner, 42);
 * live.apply({ type: 'reveal', index: 0, t: 800 });
 * const log: ReplayLog = { version: 1, config: PRESETS.beginner, seed: 42, commands: live.log() };
 *
 * const ghost = new GhostPlayer(log);
 * ghost.advanceTo(799).revealedCount; // only the opening
 * ghost.advanceTo(800).revealedCount; // what the live game had after its command
 * ghost.advanceTo(0); // time does not go back: the same view as before
 * ```
 */
export class GhostPlayer {
  /** The ghost's game, driven forward only. */
  readonly #game: Game;

  /** The logged commands, copied and frozen so that the caller's log cannot change them. */
  readonly #commands: readonly Command[];

  /** The index of the next command that has not been applied. */
  #next = 0;

  /** The view after the last applied command. Rebuilt only when a command was applied. */
  #view: GameView;

  /**
   * Prepares a ghost at the start of the log: the opening is open and no command has been applied.
   *
   * @param log - The run to play back. It is validated and played once to prove that every command is accepted.
   * @throws {@link InvalidReplayError} if the log is malformed, if its config leaves no room for a safe
   * opening, or if the game does not accept one of its commands (see `replay`).
   *
   * @example
   * ```ts
   * const ghost = new GhostPlayer({ version: 1, config: PRESETS.beginner, seed: 7, commands: [] });
   * ghost.result(); // undefined: an empty log is an idle ghost
   * ```
   */
  constructor(log: ReplayLog) {
    // `replay` validates the log and plays every command, so a bad log fails here and not in the middle of a
    // race. The finished game is thrown away: the ghost needs a game that it can drive one step at a time.
    replay(log);
    this.#commands = Object.freeze(
      log.commands.map((command) =>
        Object.freeze({ type: command.type, index: command.index, t: command.t }),
      ),
    );
    this.#game = createGame(log.config, log.seed);
    this.#view = this.#game.view();
  }

  /**
   * Moves the ghost to `tMs` and returns what its board looks like then.
   *
   * @remarks
   * Applies every command that has not been applied yet and whose `t` is not above `tMs` (a command at exactly
   * `tMs` is applied). A `tMs` that is not above the time already reached changes nothing, so `advanceTo(0)`
   * after `advanceTo(5000)` returns the view of 5000. `Infinity` plays the ghost to the end of its log. If no
   * command was applied, the same frozen view object comes back.
   *
   * @param tMs - Milliseconds since the start signal. Any number, including a negative one or `Infinity`.
   * @returns The ghost's view at `tMs`, or at the latest time reached if that is later.
   * @throws `RangeError` whose message starts `tMs` if it is not a number or is `NaN`; the ghost is unchanged.
   *
   * @example
   * ```ts
   * const ghost = new GhostPlayer({ version: 1, config: PRESETS.beginner, seed: 7, commands: [] });
   * ghost.advanceTo(1_000).status; // 'ready': an empty log never moves
   * ```
   */
  advanceTo(tMs: number): GameView {
    if (typeof tMs !== 'number' || Number.isNaN(tMs)) {
      throw new RangeError(
        `tMs must be a number, got ${typeof tMs === 'number' ? 'NaN' : `a ${typeof tMs}`}`,
      );
    }
    let applied = false;
    while (this.#next < this.#commands.length) {
      const command = this.#commands[this.#next] as Command;
      if (command.t > tMs) break;
      this.#game.apply(command);
      this.#next += 1;
      applied = true;
    }
    if (applied) this.#view = this.#game.view();
    return this.#view;
  }

  /**
   * How many safe cells the ghost has revealed so far, the opening included.
   *
   * @remarks
   * The same number as `safeCellsRevealed` of a `PlayerResult`, and the progress that the race rule compares
   * when neither player finishes (ADR-010). After a lost ghost game it keeps the value it had; it never goes down.
   *
   * @returns A whole number from 0 up to the number of safe cells on the board.
   *
   * @example
   * ```ts
   * const ghost = new GhostPlayer({ version: 1, config: PRESETS.beginner, seed: 7, commands: [] });
   * ghost.progress() > 0; // true: the shared opening is already open
   * ```
   */
  progress(): number {
    return this.#view.revealedCount;
  }

  /**
   * The record of the ghost's game once it has ended, or `undefined` while it is still going.
   *
   * @remarks
   * This is `Game.result()` of the ghost's game, so after the last command of a finished run it equals
   * `replay(log).result()`; `timeMs` is the `t` of the command that ended it. A log that stops before the end
   * of a game has no result, however far the ghost is advanced. `threeBV` here is read from the board the
   * ghost played, which is the shared board in a ghost race (ADR-010 explains why that is allowed there).
   *
   * @returns The finished game's record, or `undefined`.
   *
   * @example
   * ```ts
   * const ghost = new GhostPlayer({ version: 1, config: PRESETS.beginner, seed: 7, commands: [] });
   * ghost.result(); // undefined
   * ```
   */
  result(): GameResult | undefined {
    return this.#game.result();
  }
}
