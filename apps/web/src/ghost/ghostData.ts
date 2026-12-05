import { GhostPlayer, PRESETS } from '@minesweeper/engine';
import type { BoardConfig, ReplayLog } from '@minesweeper/engine';

// M4-T04. The runs behind a `GhostStore`, as plain immutable data, and the one place that knows which run is
// worth keeping, and how the runs are written as JSON and read back. Internal to `src/ghost`.

/** The format of the stored blob. A change of format needs a new number; a blob of another one is ignored. */
export const GHOSTS_VERSION = 1;

/**
 * The most characters the stored blob may have, written or read. A real win has tens or hundreds of commands
 * (a few kilobytes), so the cap is far above a real run and far below what a hand-made log of 100,000
 * commands (`MAX_REPLAY_COMMANDS`) would take from the browser's storage quota.
 */
export const MAX_GHOST_STORAGE_CHARS = 300_000;

/** A kept run and the time of its win, worked out by replaying it. */
export interface GhostEntry {
  readonly log: ReplayLog;
  readonly timeMs: number;
}

/** The kept runs by preset id. A `Map`, so a preset named `__proto__` is an ordinary key. */
export type GhostData = ReadonlyMap<string, GhostEntry>;

/** No run kept. */
export const EMPTY_GHOSTS: GhostData = new Map();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A frozen copy that holds only what a log is made of, so nothing the caller keeps can change it. */
function frozenCopy(log: ReplayLog): ReplayLog {
  const commands = log.commands.map((command) =>
    Object.freeze({ type: command.type, index: command.index, t: command.t }),
  );
  const { width, height, mineCount } = log.config;
  return Object.freeze({
    version: 1,
    config: Object.freeze({ width, height, mineCount }),
    seed: log.seed,
    commands: Object.freeze(commands),
  });
}

/**
 * Proves that a log is a ghost worth keeping for a board, and copies it.
 *
 * @param expected - The board of the preset the log is offered for.
 * @param log - Anything, including a value that is not a log.
 * @returns The frozen copy with the time of its win, or `null` if the log is for another board, does not
 * replay, is not a win, or wins at time 0 (a board that the opening clears: there is nothing to race).
 */
export function ghostFromLog(expected: BoardConfig, log: ReplayLog): GhostEntry | null {
  try {
    const { width, height, mineCount } = log.config;
    if (
      width !== expected.width ||
      height !== expected.height ||
      mineCount !== expected.mineCount
    ) {
      return null;
    }
    // The constructor plays the whole log, so a log that the engine would refuse throws here.
    const ghost = new GhostPlayer(log);
    ghost.advanceTo(Infinity);
    const result = ghost.result();
    if (result === undefined || result.outcome !== 'won' || result.timeMs <= 0) return null;
    return { log: frozenCopy(log), timeMs: result.timeMs };
  } catch {
    return null;
  }
}

/** The kept log of a preset, or `null`. */
export function bestGhost(data: GhostData, preset: string): ReplayLog | null {
  return data.get(preset)?.log ?? null;
}

/**
 * The data after a run is offered, or `null` if the run is refused.
 *
 * @param data - What is kept now. Never changed.
 * @param preset - The preset id; anything that is not one of the engine's presets is refused.
 * @param log - The run.
 * @returns New data with the run as the best of its preset, or `null` if it is not a valid win on the board of
 * the preset, is not strictly faster than the kept one, or would take the stored text over the size cap.
 */
export function offerGhost(data: GhostData, preset: string, log: ReplayLog): GhostData | null {
  if (!Object.hasOwn(PRESETS, preset)) return null;
  const entry = ghostFromLog(PRESETS[preset as keyof typeof PRESETS], log);
  if (entry === null) return null;
  const old = data.get(preset);
  if (old !== undefined && entry.timeMs >= old.timeMs) return null;
  const next = new Map(data).set(preset, entry);
  return serializeGhosts(next).length > MAX_GHOST_STORAGE_CHARS ? null : next;
}

/** The text that is stored: the version and one log per preset. */
export function serializeGhosts(data: GhostData): string {
  const ghosts = Object.fromEntries([...data].map(([preset, entry]) => [preset, entry.log]));
  return JSON.stringify({ version: GHOSTS_VERSION, ghosts });
}

/**
 * Reads stored text.
 *
 * @param text - What the storage gave, or `null` if it had nothing.
 * @returns The runs that are still good, or `null` if the text is missing, too long, not JSON, of another
 * version or of the wrong shape. A single bad entry (a loss, an edited log, a board that is not the preset's)
 * is dropped alone: every log is proved by replaying it, so the others can still be trusted.
 */
export function parseGhosts(text: string | null): GhostData | null {
  if (text === null || text.length > MAX_GHOST_STORAGE_CHARS) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw['version'] !== GHOSTS_VERSION || !isRecord(raw['ghosts'])) return null;
  const data = new Map<string, GhostEntry>();
  for (const [preset, value] of Object.entries(raw['ghosts'])) {
    if (!Object.hasOwn(PRESETS, preset)) continue;
    const entry = ghostFromLog(PRESETS[preset as keyof typeof PRESETS], value as ReplayLog);
    if (entry !== null) data.set(preset, entry);
  }
  return data;
}
