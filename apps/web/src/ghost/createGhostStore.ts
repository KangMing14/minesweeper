import type { StorageLike } from '../stats/LocalStorageStatsStore.js';
import type { GhostStore } from './GhostStore.js';
import { LocalStorageGhostStore } from './LocalStorageGhostStore.js';
import { MemoryGhostStore } from './MemoryGhostStore.js';

/**
 * Makes the best `GhostStore` the browser allows: over `localStorage`, or in memory if it is blocked.
 *
 * @param getStorage - Gives the storage. Asked inside a try, because `window.localStorage` itself can throw
 * (blocked cookies). Defaults to `window.localStorage`.
 * @returns A store; never throws.
 *
 * @example
 * ```ts
 * const ghosts = createGhostStore();
 * ```
 */
export function createGhostStore(
  getStorage: () => StorageLike | null = () => window.localStorage,
): GhostStore {
  try {
    const storage = getStorage();
    if (storage !== null) return new LocalStorageGhostStore(storage);
  } catch {
    // Fall through to memory.
  }
  return new MemoryGhostStore();
}
