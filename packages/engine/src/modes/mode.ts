import type { BoardConfig } from '../config.js';
import type { Game } from '../game.js';

/**
 * The name of a game mode: the key under which a `ModeRegistry` finds its rules.
 *
 * @remarks
 * A closed union on purpose. A new mode is a new member here, added by the task that writes the mode, so a
 * typo in an id is a compile error and not a lookup that fails at run time.
 *
 * @example
 * ```ts
 * const id: ModeId = 'race';
 * ```
 */
export type ModeId = 'race' | 'time-attack';

/**
 * How one player's game went, in the terms a mode compares.
 *
 * @remarks
 * Built by `GameMode.playerResult` from a `Game`. It is plain data, so it can be stored and sent.
 *
 * - `outcome`: `'won'` (every safe cell revealed), `'lost'` (a mine was reached, or the game never ended: a
 *   did-not-finish) or `'forfeit'` (the player gave up or was disconnected for too long).
 * - `timeMs`: the time of the finishing command, as in `GameResult.timeMs`; `null` when there is no finish,
 *   that is for a game that did not end and for a forfeit.
 * - `safeCellsRevealed`: how far the player got, the opening included. A race compares it when both players
 *   fail to finish (D-02, ADR-010).
 * - `threeBV`: the board's 3BV, as in `GameResult.threeBV`.
 *
 * @example
 * ```ts
 * const finished: PlayerResult = { outcome: 'won', timeMs: 41_250, safeCellsRevealed: 71, threeBV: 28 };
 * const dnf: PlayerResult = { outcome: 'lost', timeMs: null, safeCellsRevealed: 33, threeBV: 28 };
 * ```
 */
export type PlayerResult = {
  readonly outcome: 'won' | 'lost' | 'forfeit';
  readonly timeMs: number | null;
  readonly safeCellsRevealed: number;
  readonly threeBV: number;
};

/**
 * Who won a match and why.
 *
 * @remarks
 * `winnerIndex` is the position of the winner in the list of results given to `GameMode.decide`, or `null`
 * for a draw (and, in a solo mode, for a run that did not win). `reason` says which rule decided it:
 * `'faster'` (both finished, the lower time wins), `'opponent-dnf'` (one finished and the other did not),
 * `'progress'` (neither finished, more safe cells wins), `'forfeit'` (one side gave up) and `'tie'` (the rules
 * could not separate the players). The exact rules are written down in ADR-010 (M4-T03).
 *
 * @example
 * ```ts
 * const outcome: MatchOutcome = { winnerIndex: 1, reason: 'faster' };
 * const draw: MatchOutcome = { winnerIndex: null, reason: 'tie' };
 * ```
 */
export type MatchOutcome = {
  readonly winnerIndex: 0 | 1 | null;
  readonly reason: 'faster' | 'opponent-dnf' | 'progress' | 'tie' | 'forfeit';
};

/**
 * The rules of one kind of game: which board, how a player's game is scored, and who wins (Strategy).
 *
 * @remarks
 * A mode is pure: it holds no clock, no random source and no connection, so the same inputs always give the
 * same answer and a server, a client and a replay agree. Modes are found through a `ModeRegistry`, so a new
 * mode is a new class and a `register` call, and no existing code changes.
 *
 * - `id`, `displayName`: the registry key and the name a menu shows.
 * - `boardConfig()`: the board this mode plays on.
 * - `createGame(seed)`: a new game of that board for a seed, as `createGame` makes it.
 * - `playerResult(game, forfeited?)`: scores one player's game, finished or not. A game that has not ended
 *   and is not forfeited is a did-not-finish: `outcome: 'lost'` with `timeMs: null`. With `forfeited` true the
 *   outcome is `'forfeit'`, also with `timeMs: null`.
 * - `decide(results)`: the outcome for the results of all players, in player order. Each mode says how many
 *   results it accepts (one for a solo mode, two for a race) and what it does with any other number.
 *
 * **The 3BV of a game that is still running.** For a finished game `playerResult` reads everything from
 * `Game.result()`. For a running game `result()` is `undefined` and `Game` exposes no board, so an
 * implementation takes the 3BV from what its own `createGame` recorded when it built that game, and throws a
 * `RangeError` for an unfinished game it did not create instead of guessing (developer decision of
 * 2026-12-02, see `DECISIONS.md`, "Game modes (M4-T01)"). `Game` is given no way to read the layout.
 *
 * @example
 * ```ts
 * const registry = defaultModes();
 * const mode: GameMode = registry.get('race');
 * const game = mode.createGame(1234);
 * const mine: PlayerResult = mode.playerResult(game);
 * const theirs: PlayerResult = mode.playerResult(mode.createGame(1234), true);
 * const outcome: MatchOutcome = mode.decide([mine, theirs]);
 * ```
 */
export interface GameMode {
  /** The key under which a `ModeRegistry` finds this mode. */
  readonly id: ModeId;
  /** The name shown to a player. */
  readonly displayName: string;
  /** The board this mode plays on. */
  boardConfig(): BoardConfig;
  /** A new game on this mode's board for `seed`. */
  createGame(seed: number): Game;
  /** Scores one player's game; an unfinished game that is not forfeited is a did-not-finish. */
  playerResult(game: Game, forfeited?: boolean): PlayerResult;
  /** The outcome for the results of all players, in player order. */
  decide(results: readonly PlayerResult[]): MatchOutcome;
}
