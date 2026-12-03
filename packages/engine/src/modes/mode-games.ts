import type { BoardConfig } from '../config.js';
import { createGame } from '../create-game.js';
import type { Game } from '../game.js';
import type { BoardGenerator, GeneratedBoard } from '../generator.js';
import { SeededBoardGenerator } from '../generator.js';
import { computeThreeBV } from '../threebv.js';
import type { PlayerResult } from './mode.js';

/**
 * Builds the games of one mode instance and turns a player's game into a {@link PlayerResult}.
 *
 * @remarks
 * `Game.result()` is `undefined` until a game ends, and `Game` exposes no board, so the 3BV of a game that is
 * still running (a did-not-finish, a forfeit) cannot be read from the game. `create` therefore asks the
 * ordinary `SeededBoardGenerator` for the board through a thin wrapper that changes nothing, computes the 3BV
 * of that board once and remembers it for the game it builds. `score` uses `result()` for a game that has
 * ended and the remembered value for one that has not (decision of 2026-12-02, `DECISIONS.md`, "Game modes
 * (M4-T01)").
 *
 * The wrapper passes the board and the opening through untouched, so the game is the one `createGame` builds
 * for the same config and seed; a test plays both to the end and compares. The record lives in a `WeakMap`
 * owned by the instance: no module-level state, nothing outlives the game, and two instances never see each
 * other's games. A game that this instance did not build and that has not ended has no 3BV to give, so `score`
 * throws instead of guessing.
 *
 * The 3BV is an aggregate of the mine layout (D-14): this helper only hands it to the caller, which is the
 * mode. When a race may release it to a player is a rule of the match (ADR-010, M5-T05), not of this class.
 *
 * Not part of the public API: `TimeAttackMode` and `RaceMode` use it.
 *
 * @example
 * ```ts
 * const games = new ModeGames();
 * const game = games.create({ width: 9, height: 9, mineCount: 10 }, 42);
 * games.score(game); // { outcome: 'lost', timeMs: null, safeCellsRevealed: ..., threeBV: ... }
 * ```
 *
 * @internal
 */
export class ModeGames {
  readonly #threeBV = new WeakMap<Game, number>();

  /**
   * Creates the game for a config and a seed, exactly as `createGame` does, and remembers its 3BV.
   *
   * @param config - The board. Validated by the generator.
   * @param seed - The seed, a whole number from 0 to 4294967295.
   * @returns The new game, with its opening already revealed.
   * @throws `InvalidBoardConfigError` for a bad config and `RangeError` for a bad seed, as `createGame` does;
   *   nothing is recorded then.
   */
  create(config: BoardConfig, seed: number): Game {
    const inner = new SeededBoardGenerator();
    let threeBV: number | undefined;
    const recording: BoardGenerator = {
      generate(forConfig: BoardConfig, forSeed: number): GeneratedBoard {
        const generated = inner.generate(forConfig, forSeed);
        threeBV = computeThreeBV(generated.board);
        return generated;
      },
    };
    const game = createGame(config, seed, recording);
    if (threeBV === undefined) throw new Error('the generator did not produce a board');
    this.#threeBV.set(game, threeBV);
    return game;
  }

  /**
   * Maps a game to a {@link PlayerResult}.
   *
   * @remarks
   * `forfeited` wins over everything: the outcome is `'forfeit'` and `timeMs` is `null`. Otherwise a won or
   * lost game reports its own outcome and the `timeMs` of its result, and a game that has not ended is a
   * did-not-finish: `'lost'` with `timeMs: null`. `safeCellsRevealed` is the number of safe cells open now,
   * the opening included.
   *
   * @param game - A game that this instance built, or any game that has ended.
   * @param forfeited - True if the player gave up or was forfeited by the match.
   * @returns The player's result.
   * @throws `RangeError` whose message starts with `game` for a game that has not ended and that this
   *   instance did not build, because its 3BV is unknown.
   */
  score(game: Game, forfeited = false): PlayerResult {
    const result = game.result();
    const threeBV = result !== undefined ? result.threeBV : this.#threeBV.get(game);
    if (threeBV === undefined) {
      throw new RangeError(
        'game: this game has not ended and was not created by this mode, so its 3BV is unknown',
      );
    }
    const safeCellsRevealed = game.view().revealedCount;
    if (forfeited) return { outcome: 'forfeit', timeMs: null, safeCellsRevealed, threeBV };
    if (result !== undefined) {
      return { outcome: result.outcome, timeMs: result.timeMs, safeCellsRevealed, threeBV };
    }
    return { outcome: 'lost', timeMs: null, safeCellsRevealed, threeBV };
  }
}
