import type { ReplayLog } from '@minesweeper/engine';

// M4-T04. Where the player's best run of each difficulty is kept, to be played back as a ghost (M4-T05). It
// follows the pattern of `StatsStore` (M3-T07): an interface, a memory store, a `localStorage` store and a
// factory. The name is not canonical; the task text names the file (`ARCHITECTURE.md`, "Ghosts").

/**
 * The best run of each difficulty: the fastest win, as a `ReplayLog` that `GhostPlayer` can play back.
 *
 * @remarks
 * A store never throws. If it cannot keep a run it keeps it for this visit. It keeps only what it has proved:
 * a log is accepted only if the engine replays it, it is a win on the board of the preset, and it is faster
 * than the run already kept. What `best` returns is therefore safe to hand to `new GhostPlayer(...)`.
 *
 * The logs hold the player's own commands and no mine position (D-14 is not affected), and they stay in this
 * browser: nothing sends them anywhere, and nothing trusts them for a leaderboard or a rating (M8-T01 replays
 * what the server receives).
 *
 * @example
 * ```ts
 * const store: GhostStore = createGhostStore();
 * store.offer('beginner', logOfAWonGame); // true: the first win is the best so far
 * store.best('beginner'); // the log again, frozen
 * ```
 */
export interface GhostStore {
  /**
   * The best run of a difficulty.
   *
   * @param preset - The preset id: `'beginner'`, `'intermediate'` or `'expert'`.
   * @returns The kept log, frozen, or `null` if the difficulty has none (or is not a preset).
   */
  best(preset: string): ReplayLog | null;

  /**
   * Offers a finished run. It becomes the ghost of the difficulty if it is a win that is faster than the one
   * kept (or if none is kept).
   *
   * @param preset - The preset id the run was played on.
   * @param log - The run, as `LocalSession.replayLog()` gives it. The store copies what it keeps.
   * @returns `true` if the run is now the best (kept at least for this visit), `false` if it was refused: a
   * loss, a log that does not replay, a board that is not the preset's, a win at time 0, a run that is not
   * faster, or one that would pass the size cap.
   */
  offer(preset: string, log: ReplayLog): boolean;
}
