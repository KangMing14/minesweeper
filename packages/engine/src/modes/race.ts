import type { BoardConfig } from '../config.js';
import { PRESETS } from '../config.js';
import type { Game } from '../game.js';
import { ModeGames } from './mode-games.js';
import type { GameMode, MatchOutcome, PlayerResult } from './mode.js';

/**
 * The versus mode: two players race on one seeded board and the rules below say who won (ADR-010).
 *
 * @remarks
 * Both players get the same seed, so the same board and the same safe opening. A race is one round
 * (D-03). The rules, in the order `decide` applies them:
 *
 * 1. **A forfeit loses** to any result that is not a forfeit, whatever else happened:
 *    `{ winnerIndex: <the other>, reason: 'forfeit' }`. Two forfeits are a draw, `'tie'`.
 * 2. **Both won:** the lower `timeMs` wins, `'faster'`. Equal times are a draw, `'tie'`. This includes two
 *    wins at `timeMs` 0 on a board that the opening clears (M2-T03), which nothing can separate.
 * 3. **One won:** that player wins, `'opponent-dnf'`, however far the other got.
 * 4. **Neither won** (a mine hit ends a run, so both did not finish, D-02): more `safeCellsRevealed` wins,
 *    `'progress'`. Equal progress is a draw, `'tie'`. The time of a mine hit does not count.
 *
 * `decide` is symmetric: swapping the two results swaps `winnerIndex` and changes nothing else. It reads
 * only the two results, so the same inputs always give the same outcome.
 *
 * **The clock** starts at the start signal, as in solo play, and not at the first click, so `timeMs`
 * includes the time before the first click.
 *
 * **Which board.** The ranked race board is `intermediate` (D-01). The registry has one `'race'` slot, so
 * `defaultModes()` registers the intermediate instance; a caller that wants another difficulty (the ghost
 * race of M4-T05) builds `new RaceMode(preset)`, as with `TimeAttackMode`.
 *
 * **D-14.** Both players share one board, so the mine layout, `exposedMines`, `GameLost.mineIndex` and the
 * 3BV of a result are released to a player only when the match result is final for both players. That is a
 * rule of the match (ADR-010, M5-T05); this class only scores games and never gives out layout data. The
 * 3BV that `playerResult` reports comes from the board `createGame` built (see the internal `ModeGames`), so
 * a game that this instance did not build and that has not ended cannot be scored.
 *
 * @example
 * ```ts
 * const mode = new RaceMode();
 * const a = mode.createGame(1234);
 * const b = mode.createGame(1234); // the same board
 * const mine = mode.playerResult(a);
 * const theirs = mode.playerResult(b, true); // the opponent left
 * mode.decide([mine, theirs]); // { winnerIndex: 0, reason: 'forfeit' }
 * ```
 */
export class RaceMode implements GameMode {
  /** Always `'race'`. */
  readonly id = 'race' as const;

  /** The name of the mode: `'Race'`. */
  readonly displayName = 'Race';

  /** The board of this instance, a key of `PRESETS`; `'intermediate'`, the ranked board, by default. */
  readonly preset: keyof typeof PRESETS;

  readonly #games = new ModeGames();

  /**
   * Creates the mode for one board.
   *
   * @param preset - `'beginner'`, `'intermediate'` or `'expert'`; `'intermediate'` when omitted.
   * @throws `RangeError` whose message starts with `preset` for any other value.
   *
   * @example
   * ```ts
   * const ranked = new RaceMode();
   * const ghostRace = new RaceMode('expert');
   * ```
   */
  constructor(preset: keyof typeof PRESETS = 'intermediate') {
    // `Object.hasOwn` and not `in`, so names that every object has ('constructor', '__proto__') are refused.
    if (typeof preset !== 'string' || !Object.hasOwn(PRESETS, preset)) {
      throw new RangeError(
        `preset: expected one of ${Object.keys(PRESETS).join(', ')}, got ${String(preset)}`,
      );
    }
    this.preset = preset;
  }

  /** The board of this instance: a frozen config from `PRESETS`. */
  boardConfig(): BoardConfig {
    return PRESETS[this.preset];
  }

  /**
   * Creates one player's game for a seed, with its opening already revealed. Call it once per player with
   * the same seed to give both the same board.
   *
   * @param seed - A whole number from 0 to 4294967295.
   * @throws `RangeError` whose message starts with `seed` for a bad seed.
   */
  createGame(seed: number): Game {
    return this.#games.create(this.boardConfig(), seed);
  }

  /**
   * Maps a player's game to a result: won, lost, a did-not-finish, or a forfeit.
   *
   * @param game - A game this instance created, or any game that has ended.
   * @param forfeited - True if the player gave up or was forfeited by the match.
   * @throws `RangeError` whose message starts with `game` for a game that has not ended and that this
   *   instance did not create, because its 3BV is unknown.
   */
  playerResult(game: Game, forfeited = false): PlayerResult {
    return this.#games.score(game, forfeited);
  }

  /**
   * Names the winner of a race.
   *
   * @param results - Exactly two results, in player order.
   * @returns The outcome; `winnerIndex` is the position of the winner in `results`, `null` for a draw.
   * @throws `RangeError` whose message starts with `results` unless there are exactly two results, with
   *   `results[i].outcome` for an outcome that is not `'won'`, `'lost'` or `'forfeit'`, with
   *   `results[i].timeMs` for a win without a finite time from 0, and with `results[i].safeCellsRevealed`
   *   for a count that is not a whole number from 0.
   *
   * @example
   * ```ts
   * const mode = new RaceMode();
   * const fast = { outcome: 'won', timeMs: 8_000, safeCellsRevealed: 216, threeBV: 60 } as const;
   * const slow = { ...fast, timeMs: 9_000 };
   * mode.decide([slow, fast]); // { winnerIndex: 1, reason: 'faster' }
   * ```
   */
  decide(results: readonly PlayerResult[]): MatchOutcome {
    if (results.length !== 2) {
      throw new RangeError(
        `results: a race has exactly two results, got ${String(results.length)}`,
      );
    }
    const [a, b] = results as readonly [PlayerResult, PlayerResult];
    // Validate both before deciding, so a bad second result is never hidden by an early answer.
    for (const [i, result] of [a, b].entries()) validateResult(result, i);

    if (a.outcome === 'forfeit' || b.outcome === 'forfeit') {
      if (a.outcome === b.outcome) return { winnerIndex: null, reason: 'tie' };
      return { winnerIndex: a.outcome === 'forfeit' ? 1 : 0, reason: 'forfeit' };
    }
    if (a.outcome === 'won' && b.outcome === 'won') {
      return compare(a.timeMs as number, b.timeMs as number, 'faster', true);
    }
    if (a.outcome === 'won') return { winnerIndex: 0, reason: 'opponent-dnf' };
    if (b.outcome === 'won') return { winnerIndex: 1, reason: 'opponent-dnf' };
    return compare(a.safeCellsRevealed, b.safeCellsRevealed, 'progress', false);
  }
}

/** Throws a `RangeError` that starts with the position of the first thing wrong with one result. */
function validateResult(result: PlayerResult, i: number): void {
  const { outcome, timeMs, safeCellsRevealed } = result;
  if (outcome !== 'won' && outcome !== 'lost' && outcome !== 'forfeit') {
    throw new RangeError(
      `results[${String(i)}].outcome: expected won, lost or forfeit, got ${String(outcome)}`,
    );
  }
  if (
    outcome === 'won' &&
    !(typeof timeMs === 'number' && Number.isFinite(timeMs) && timeMs >= 0)
  ) {
    throw new RangeError(
      `results[${String(i)}].timeMs: a win needs a finite time from 0, got ${String(timeMs)}`,
    );
  }
  if (!Number.isSafeInteger(safeCellsRevealed) || safeCellsRevealed < 0) {
    throw new RangeError(
      `results[${String(i)}].safeCellsRevealed: expected a whole number from 0, got ${String(safeCellsRevealed)}`,
    );
  }
}

/** Picks the player with the lower (`lowerWins`) or higher value; equal values are a draw. */
function compare(
  a: number,
  b: number,
  reason: 'faster' | 'progress',
  lowerWins: boolean,
): MatchOutcome {
  if (a === b) return { winnerIndex: null, reason: 'tie' };
  const firstWins = lowerWins ? a < b : a > b;
  return { winnerIndex: firstWins ? 0 : 1, reason };
}
