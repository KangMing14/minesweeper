import type { ReplayLog } from '@minesweeper/engine';
import type { StorageLike } from '../stats/LocalStorageStatsStore.js';
import {
  EMPTY_GHOSTS,
  bestGhost,
  offerGhost,
  parseGhosts,
  serializeGhosts,
  type GhostData,
} from './ghostData.js';
import type { GhostStore } from './GhostStore.js';

/** The `localStorage` key of the best runs, next to the statistics' `minesweeper.stats`. */
export const GHOSTS_STORAGE_KEY = 'minesweeper.ghosts';

/**
 * A `GhostStore` over a `Storage`: one versioned JSON blob under one key.
 *
 * @remarks
 * The storage is read again on every call, so a second tab's runs are seen and judged against; the text is
 * parsed (and every log replayed) only when it differs from what was read last, so asking is cheap. A blob
 * that cannot be read counts as nothing stored and is replaced by the next run that is kept. If reading
 * throws, the store uses the last runs it saw or wrote; if writing throws (full, blocked), the run stays in
 * memory for this visit.
 *
 * @example
 * ```ts
 * const store = new LocalStorageGhostStore(window.localStorage);
 * store.offer('beginner', log); // true if it is the fastest win so far
 * ```
 */
export class LocalStorageGhostStore implements GhostStore {
  readonly #storage: StorageLike;
  readonly #key: string;
  #known: GhostData = EMPTY_GHOSTS;
  /** The text that `#known` was read from or written as; a read of the same text needs no parsing. */
  #knownText: string | null = null;

  constructor(storage: StorageLike, key: string = GHOSTS_STORAGE_KEY) {
    this.#storage = storage;
    this.#key = key;
  }

  #read(): GhostData {
    try {
      const text = this.#storage.getItem(this.#key);
      if (text !== null && text === this.#knownText) return this.#known;
      const stored = parseGhosts(text);
      if (stored !== null) {
        this.#known = stored;
        this.#knownText = text;
      }
    } catch {
      // Blocked storage: keep what we know.
    }
    return this.#known;
  }

  best(preset: string): ReplayLog | null {
    return bestGhost(this.#read(), preset);
  }

  offer(preset: string, log: ReplayLog): boolean {
    const next = offerGhost(this.#read(), preset, log);
    if (next === null) return false;
    this.#known = next;
    try {
      const text = serializeGhosts(next);
      this.#storage.setItem(this.#key, text);
      this.#knownText = text;
    } catch {
      // Full or blocked: the run stays in memory for this visit.
    }
    return true;
  }
}
