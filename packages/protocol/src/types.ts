import type { GameEvent, GameLost, GameView } from '@minesweeper/engine';

/**
 * An engine event as it travels in a `delta`: the engine's `GameEvent` with one difference, the `gameLost`
 * variant has no `mineIndex`. A player's own game over is earlier than the match result, so a `delta` must
 * not name a mine (D-14, ADR-010; after a losing chord the engine's `mineIndex` is a mine the player did
 * not click). The mine layout appears only in `result`.
 *
 * @example
 * ```ts
 * const lost: DeltaEvent = { type: 'gameLost', t: 4210 };
 * ```
 */
export type DeltaEvent = Exclude<GameEvent, GameLost> | Omit<GameLost, 'mineIndex'>;

/**
 * A game view that carries no layout: the engine's `GameView` without `exposedMines` and `explodedMine`.
 * This is what `started` carries, and what any frame sent before the match result is final may carry.
 *
 * @example
 * ```ts
 * const view: LiveGameView = mirror.view(); // a GameView without a layout
 * ```
 */
export type LiveGameView = Omit<GameView, 'exposedMines' | 'explodedMine'>;

/**
 * A game view that may carry the released layout: the engine's `GameView`, with `exposedMines` and
 * `explodedMine`. Only `result` carries one (ADR-017, ADR-018).
 *
 * @example
 * ```ts
 * const board: FinishedGameView = message.view;
 * ```
 */
export type FinishedGameView = GameView;
