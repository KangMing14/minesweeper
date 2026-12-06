import { PRESETS, RaceMode, TimeAttackMode } from '@minesweeper/engine';
import type { BoardConfig } from '@minesweeper/engine';
import type { PresetId } from '../state/appStore.js';

// M3-T05. How the engine's presets (D-01 working values) appear to the player. M4-T02: each difficulty is
// one `TimeAttackMode`, and its board is read from the mode.

/** One difficulty on the menu. */
export interface PresetInfo {
  /** The key in the engine's `PRESETS`. */
  readonly id: PresetId;
  /** The name the player sees. */
  readonly name: string;
  /** The board, as this difficulty's mode gives it. */
  readonly config: BoardConfig;
  /**
   * The solo mode of this difficulty. `defaultModes()` registers only the beginner one (the registry has one
   * `'time-attack'` slot), so the menu builds the three itself (developer decision of 2026-12-03).
   */
  readonly mode: TimeAttackMode;
}

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** The presets in the engine's order: easiest first. */
export const PRESET_LIST: readonly PresetInfo[] = (Object.keys(PRESETS) as PresetId[]).map((id) => {
  const mode = new TimeAttackMode(id);
  return { id, name: capitalize(id), config: mode.boardConfig(), mode };
});

/**
 * The race rules of each difficulty (M4-T05). The registry's one `'race'` slot holds the intermediate mode, so
 * the ghost race builds the mode of the difficulty it was asked for, as the menu does for `TimeAttackMode`
 * (developer decision of 2026-12-04, `DECISIONS.md`, "Race rules and ADR-010 (M4-T03)").
 */
const RACE_MODES: ReadonlyMap<PresetId, RaceMode> = new Map(
  PRESET_LIST.map(({ id }) => [id, new RaceMode(id)]),
);

/**
 * The race mode of a difficulty.
 *
 * @param id - The preset id.
 * @returns A `RaceMode` on that preset's board.
 * @example
 * ```ts
 * raceModeOf('expert').boardConfig().width; // 30
 * ```
 */
export function raceModeOf(id: PresetId): RaceMode {
  const mode = RACE_MODES.get(id);
  if (mode === undefined) throw new RangeError(`unknown preset: ${String(id)}`);
  return mode;
}

/**
 * Finds a preset by id.
 *
 * @param id - The preset id.
 * @returns Its name and board.
 * @example
 * ```ts
 * presetInfo('expert').name; // 'Expert'
 * ```
 */
export function presetInfo(id: PresetId): PresetInfo {
  const info = PRESET_LIST.find((preset) => preset.id === id);
  if (info === undefined) throw new RangeError(`unknown preset: ${String(id)}`);
  return info;
}

/**
 * The size of a board and its mines in words: `9 × 9, 10 mines`.
 *
 * @param config - The board.
 * @returns The text.
 * @example
 * ```ts
 * describeBoard({ width: 9, height: 9, mineCount: 1 }); // '9 × 9, 1 mine'
 * ```
 */
export function describeBoard(config: BoardConfig): string {
  const mines = config.mineCount === 1 ? 'mine' : 'mines';
  return `${config.width} × ${config.height}, ${config.mineCount} ${mines}`;
}
