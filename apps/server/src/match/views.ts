import type { GameEvent, GameView } from '@minesweeper/engine';
import type { DeltaEvent, LiveGameView } from '@minesweeper/protocol';

/**
 * The engine's event as it may travel to a player in the middle of a match. A loss loses its `mineIndex`:
 * after a losing chord it names a mine the player did not click (D-14, ADR-010). Every other event holds
 * only what the player has revealed or flagged.
 *
 * @example
 * ```ts
 * toDeltaEvent({ type: 'gameLost', t: 120, mineIndex: 33 }); // { type: 'gameLost', t: 120 }
 * ```
 */
export function toDeltaEvent(event: GameEvent): DeltaEvent {
  if (event.type === 'gameLost') return Object.freeze({ type: 'gameLost' as const, t: event.t });
  return event;
}

/**
 * A view with no layout in it, at any status. The fields are listed one by one and not "everything except",
 * so a field that the engine adds to `GameView` later stays out until someone decides it may travel.
 *
 * @example
 * ```ts
 * toLiveView(game.view()).exposedMines; // undefined, even after the player's own loss
 * ```
 */
export function toLiveView(view: GameView): LiveGameView {
  return Object.freeze({
    width: view.width,
    height: view.height,
    status: view.status,
    cells: view.cells,
    revealedCount: view.revealedCount,
    flagCount: view.flagCount,
    minesRemaining: view.minesRemaining,
  });
}
