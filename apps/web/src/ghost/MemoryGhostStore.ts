import type { ReplayLog } from '@minesweeper/engine';
import { EMPTY_GHOSTS, bestGhost, offerGhost, type GhostData } from './ghostData.js';
import type { GhostStore } from './GhostStore.js';

/**
 * A `GhostStore` that keeps the runs for as long as the page lives. It is the fallback when the browser's
 * storage is blocked, and what tests use.
 *
 * @example
 * ```ts
 * const store = new MemoryGhostStore();
 * store.best('beginner'); // null
 * ```
 */
export class MemoryGhostStore implements GhostStore {
  #data: GhostData = EMPTY_GHOSTS;

  best(preset: string): ReplayLog | null {
    return bestGhost(this.#data, preset);
  }

  offer(preset: string, log: ReplayLog): boolean {
    const next = offerGhost(this.#data, preset, log);
    if (next === null) return false;
    this.#data = next;
    return true;
  }
}
