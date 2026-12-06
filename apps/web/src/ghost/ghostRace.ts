import { GhostPlayer } from '@minesweeper/engine';
import type { GameResult, GameView, PlayerResult, ReplayLog } from '@minesweeper/engine';

// M4-T05. The pure pieces of the ghost race that are not React: how long a stored ghost takes, what the mini
// board may show of the ghost's game, and how the two sides' results are made for `RaceMode.decide`. Not
// canonical names and not part of any package's public API.

/**
 * How long a stored ghost takes to win, to show on the menu.
 *
 * @param log - A run from the ghost store.
 * @returns The `t` of the winning command, or `null` if the log does not end in a win.
 * @example
 * ```ts
 * ghostTimeMs(store.best('beginner')!); // 12345
 * ```
 */
export function ghostTimeMs(log: ReplayLog): number | null {
  const ghost = new GhostPlayer(log);
  ghost.advanceTo(Infinity);
  const result = ghost.result();
  return result?.outcome === 'won' ? result.timeMs : null;
}

/**
 * The view of the ghost's game with the mine layout taken out, for the mini board.
 *
 * @remarks
 * The ghost plays the board that the player is playing. Once the ghost's game ends, its view carries
 * `exposedMines`, which is the layout of the player's own board while the player may still be playing it.
 * ADR-010 does not bind a local ghost race, but the mini board must show nothing that the ghost has not
 * revealed, so the list never reaches it. The same object comes back when there is nothing to remove, so the
 * renderer's cheap "same view" path still works while the ghost has not ended.
 *
 * @param view - The ghost's view.
 * @returns A view without `exposedMines`.
 * @example
 * ```ts
 * miniBoard.render(stripLayout(ghost.advanceTo(elapsedMs)));
 * ```
 */
export function stripLayout(view: GameView): GameView {
  if (view.exposedMines === undefined) return view;
  const copy: { -readonly [K in keyof GameView]: GameView[K] } = { ...view };
  delete copy.exposedMines;
  return Object.freeze(copy);
}

/**
 * The player's result for `decide`, from the engine's record of a finished game.
 *
 * @param record - `GameSession.result()` of a game that ended.
 * @returns The result with the player's time.
 * @example
 * ```ts
 * playerResultOf(session.result()!).outcome; // 'won'
 * ```
 */
export function playerResultOf(record: GameResult): PlayerResult {
  return {
    outcome: record.outcome,
    timeMs: record.timeMs,
    safeCellsRevealed: record.safeCellsRevealed,
    threeBV: record.threeBV,
  };
}

/**
 * The result of a player whose game did not end: the ghost came first, or the game is stuck.
 *
 * @remarks
 * `RaceMode.playerResult` cannot score this game: it needs a `Game` that the mode built, and the screen only
 * holds a `GameSession`. Both sides play one board, and 3BV is a value of the board, so the ghost's 3BV
 * stands in for the player's. `decide` never reads it.
 *
 * @param view - The player's view when the race ended.
 * @param threeBV - The board's 3BV, from the ghost's result.
 * @returns A did-not-finish with the cells cleared so far.
 * @example
 * ```ts
 * unfinishedResult(session.view(), ghostResult.threeBV).timeMs; // null
 * ```
 */
export function unfinishedResult(view: GameView, threeBV: number): PlayerResult {
  return { outcome: 'lost', timeMs: null, safeCellsRevealed: view.revealedCount, threeBV };
}

/**
 * The ghost's result for `decide`. A stored ghost is always a win, so after `advanceTo(Infinity)` this is
 * its record; a ghost that has not ended is a did-not-finish with its progress (the store never hands out
 * such a log, so this is a guard and not a case of play).
 *
 * @param ghost - The ghost, advanced as far as the race went.
 * @returns The ghost's result.
 * @example
 * ```ts
 * ghost.advanceTo(Infinity);
 * ghostPlayerResult(ghost).outcome; // 'won'
 * ```
 */
export function ghostPlayerResult(ghost: GhostPlayer): PlayerResult {
  const record = ghost.result();
  if (record !== undefined) return playerResultOf(record);
  return { outcome: 'lost', timeMs: null, safeCellsRevealed: ghost.progress(), threeBV: 0 };
}
