import { randomInt } from 'node:crypto';
import type { Prng } from '@minesweeper/engine';

/**
 * The random source of the running server: the operating system's, through `crypto.randomInt`. The engine's
 * own `Prng` interface is used so that a test can give the manager a scripted one (the engine never reads a
 * random source itself, ADR-002; the seed of a match is drawn here and passed in).
 *
 * @example
 * ```ts
 * const manager = new MatchManager({ clock, timers, rng: systemRng });
 * ```
 */
export const systemRng: Prng = {
  nextUint32: () => randomInt(0, 2 ** 32),
  nextInt: (maxExclusive: number) => randomInt(0, maxExclusive),
};
