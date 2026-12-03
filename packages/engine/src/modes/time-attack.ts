import type { BoardConfig } from '../config.js';
import { PRESETS } from '../config.js';
import type { Game } from '../game.js';
import { ModeGames } from './mode-games.js';
import type { GameMode, MatchOutcome, PlayerResult } from './mode.js';

/**
 * The solo mode: one player, one board of a classic difficulty, the fastest clear counts.
 *
 * @remarks
 * There is one `TimeAttackMode` per difficulty, because a solo run has no opponent to share a board with and
 * the three classic boards differ only in size. All of them have the id `'time-attack'`, which is the one
 * slot that `ModeId` has for the mode (the milestone fixes that type). A `ModeRegistry` can hold only one
 * mode per id, so `defaultModes()` registers one instance, the beginner board, and a caller that wants
 * another difficulty (the web menu) builds its own with `new TimeAttackMode(preset)` and reads the board
 * from `boardConfig()`. The registered instance is a lookup default, not the only solo board; read
 * {@link TimeAttackMode.preset} when the difficulty matters. This follows the developer's decision of
 * 2026-12-03 (option A of M4-T02).
 *
 * The rules, for one player:
 *
 * - **The clock** starts at the start signal of the session, as in a race, and not at the first click, so
 *   one definition of time serves both modes (to be recorded in ADR-010, M4-T03). `PlayerResult.timeMs` is
 *   the `timeMs` of `Game.result()`, which includes the time before the first click.
 * - **A run** is `'won'` when every safe cell is open and `'lost'` when a mine was reached; a game that is
 *   abandoned is a did-not-finish, `'lost'` with `timeMs: null` (the contract of `GameMode.playerResult`).
 * - **`decide`** takes the single result and names the run: a win has `winnerIndex: 0` with reason
 *   `'faster'` (the player beat the clock, there being nobody else to beat), a run that did not win has
 *   `winnerIndex: null` with reason `'opponent-dnf'`, and a forfeit has `winnerIndex: null` with reason
 *   `'forfeit'`. The reasons come from the closed set of `MatchOutcome`, so `'opponent-dnf'` for a solo loss
 *   reads oddly: it means "the run did not finish", and a solo screen should say so in its own words.
 *
 * The 3BV that `playerResult` reports for a game that has not ended comes from the board that
 * `createGame` built, which this mode instance remembers (see the internal `ModeGames`). The object is
 * therefore stateful in that one narrow way; it holds no global state, and the record lives only as long as
 * the game does. A game that this instance did not build and that has not ended cannot be scored.
 *
 * D-14 does not apply: a solo run shares its board with nobody, and a player's own finished game may expose
 * its mines (`CLAUDE.md`, rule 8).
 *
 * @example
 * ```ts
 * const mode = new TimeAttackMode('intermediate');
 * const game = mode.createGame(42);
 * game.apply({ type: 'reveal', index: 0, t: 1_200 });
 * const result = mode.playerResult(game); // a did-not-finish while the game is running
 * mode.decide([result]); // { winnerIndex: null, reason: 'opponent-dnf' }
 * ```
 */
export class TimeAttackMode implements GameMode {
  /** Always `'time-attack'`; the difficulty is {@link TimeAttackMode.preset}. */
  readonly id = 'time-attack' as const;

  /** The name of the mode, without the difficulty: `'Time attack'`. */
  readonly displayName = 'Time attack';

  /** The difficulty of this instance, a key of `PRESETS`. */
  readonly preset: keyof typeof PRESETS;

  readonly #games = new ModeGames();

  /**
   * Creates the mode for one difficulty.
   *
   * @param preset - `'beginner'`, `'intermediate'` or `'expert'`; `'beginner'` when omitted.
   * @throws `RangeError` whose message starts with `preset` for any other value.
   */
  constructor(preset: keyof typeof PRESETS = 'beginner') {
    // `Object.hasOwn` and not `in`, so names that every object has ('constructor', '__proto__') are refused.
    if (typeof preset !== 'string' || !Object.hasOwn(PRESETS, preset)) {
      throw new RangeError(
        `preset: expected one of ${Object.keys(PRESETS).join(', ')}, got ${String(preset)}`,
      );
    }
    this.preset = preset;
  }

  /** The board of this difficulty: a frozen config from `PRESETS`. */
  boardConfig(): BoardConfig {
    return PRESETS[this.preset];
  }

  /**
   * Creates the game for a seed, with its opening already revealed.
   *
   * @param seed - A whole number from 0 to 4294967295.
   * @throws `RangeError` whose message starts with `seed` for a bad seed.
   */
  createGame(seed: number): Game {
    return this.#games.create(this.boardConfig(), seed);
  }

  /**
   * Maps a game to a result: won, lost, a did-not-finish, or a forfeit.
   *
   * @param game - A game this instance created, or any game that has ended.
   * @param forfeited - True if the player gave up; the outcome is then `'forfeit'` with `timeMs: null`.
   * @throws `RangeError` whose message starts with `game` for a game that has not ended and that this
   *   instance did not create, because its 3BV is unknown.
   */
  playerResult(game: Game, forfeited = false): PlayerResult {
    return this.#games.score(game, forfeited);
  }

  /**
   * Names the outcome of a solo run.
   *
   * @param results - Exactly one result.
   * @throws `RangeError` whose message starts with `results` unless there is exactly one result, and
   *   starting with `results[0].outcome` for an outcome that is not `'won'`, `'lost'` or `'forfeit'`.
   */
  decide(results: readonly PlayerResult[]): MatchOutcome {
    const [only] = results;
    if (results.length !== 1 || only === undefined) {
      throw new RangeError(
        `results: a time-attack run has exactly one result, got ${String(results.length)}`,
      );
    }
    switch (only.outcome) {
      case 'won':
        return { winnerIndex: 0, reason: 'faster' };
      case 'lost':
        return { winnerIndex: null, reason: 'opponent-dnf' };
      case 'forfeit':
        return { winnerIndex: null, reason: 'forfeit' };
      default:
        throw new RangeError(
          `results[0].outcome: expected won, lost or forfeit, got ${String(only.outcome)}`,
        );
    }
  }
}
