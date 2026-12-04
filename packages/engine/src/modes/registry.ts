import type { GameMode, ModeId } from './mode.js';
import { RaceMode } from './race.js';
import { TimeAttackMode } from './time-attack.js';

/**
 * A lookup of game modes by id.
 *
 * @remarks
 * Each registry owns its modes and shares nothing with any other, so there is no global state and a test
 * can build its own. Registering the same id twice is refused (the first mode stays), and asking for an id
 * nobody registered throws, so a missing mode is never silent. `list()` keeps registration order, which is
 * the order a menu shows.
 *
 * Errors: both messages start with `id`, the offending argument, like the other validation errors of the
 * engine. An unknown id is a `RangeError`; a duplicate is a plain `Error`, because the id is fine and it is
 * the state of the registry that refuses it.
 *
 * @example
 * ```ts
 * const registry = new ModeRegistry();
 * registry.register(someMode);
 * registry.get(someMode.id) === someMode; // true
 * registry.list(); // [someMode]
 * registry.get('race'); // throws RangeError if no race mode was registered
 * ```
 */
export class ModeRegistry {
  readonly #modes = new Map<string, GameMode>();

  /**
   * Adds a mode under its `id`.
   *
   * @param mode - The mode to add.
   * @throws Error if a mode with the same id is already registered; nothing changes.
   *
   * @example
   * ```ts
   * const registry = new ModeRegistry();
   * registry.register(someMode);
   * ```
   */
  register(mode: GameMode): void {
    if (this.#modes.has(mode.id)) {
      throw new Error(`id: a mode with id "${mode.id}" is already registered`);
    }
    this.#modes.set(mode.id, mode);
  }

  /**
   * Finds the mode registered under an id.
   *
   * @param id - The id to look up.
   * @returns The mode, the same object that was registered.
   * @throws RangeError if no mode is registered under `id`.
   *
   * @example
   * ```ts
   * const mode = defaultModes().get('time-attack');
   * ```
   */
  get(id: ModeId): GameMode {
    const mode = this.#modes.get(id);
    if (mode === undefined) {
      throw new RangeError(`id: no mode is registered with id "${String(id)}"`);
    }
    return mode;
  }

  /**
   * Lists every registered mode, oldest registration first.
   *
   * @returns A new frozen array on every call; changing the registry later does not change a list already read.
   *
   * @example
   * ```ts
   * for (const mode of defaultModes().list()) console.log(mode.displayName);
   * ```
   */
  list(): readonly GameMode[] {
    return Object.freeze([...this.#modes.values()]);
  }
}

/**
 * Makes a registry that holds the built-in game modes.
 *
 * @remarks
 * The one place where built-in modes are registered: no mode registers itself by being imported, so loading
 * a file never changes anything. It builds a new registry on every call, with new mode objects. Today it
 * holds `TimeAttackMode` (M4-T02), the beginner board, and `RaceMode` (M4-T03), the ranked intermediate
 * board. Each id has one slot, so the other difficulties are built by the caller with
 * `new TimeAttackMode(preset)` and `new RaceMode(preset)`.
 *
 * @returns A new `ModeRegistry`.
 *
 * @example
 * ```ts
 * const registry = defaultModes();
 * const solo = registry.get('time-attack'); // beginner
 * const race = registry.get('race'); // intermediate, the ranked board
 * ```
 */
export function defaultModes(): ModeRegistry {
  const registry = new ModeRegistry();
  // One `'time-attack'` slot, so the beginner board is the registered default; a caller that wants another
  // difficulty builds its own `TimeAttackMode(preset)` (developer decision of 2026-12-03, option A).
  registry.register(new TimeAttackMode());
  // One `'race'` slot: the ranked board (intermediate, D-01, ADR-010). The ghost race builds other boards with
  // `new RaceMode(preset)`.
  registry.register(new RaceMode());
  return registry;
}
