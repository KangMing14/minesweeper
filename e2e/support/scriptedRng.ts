import type { Prng } from '@minesweeper/engine';

// M5-T08. The random source of the test server. The real server draws join codes and seeds from
// `crypto.randomInt`, so no client can know a board; the product has no seed parameter on purpose. The
// browser tests need a known board, so their server (`raceServer.ts`) is built with this source instead.
// Imported with its `.ts` extension, because Node runs the server entry by stripping types.

const UINT32 = 2 ** 32;

/**
 * Makes a `Prng` for the match manager of the test server: every `nextUint32` (the seed of a match) is the
 * given seed, and `nextInt` counts up, so a join code (six `nextInt` draws) differs from the one before it.
 *
 * @remarks Join codes use an alphabet of 31 characters and a match takes six draws; six and 31 share no
 * factor, so 31 matches in a row get 31 different codes. The match manager draws a code again when one is
 * in use, so a repeat after that would be a retry and never a clash.
 *
 * @param seed - The seed of every match, a whole number from 0 to 4294967295.
 * @returns The scripted source.
 * @throws RangeError if `seed` is not such a number.
 * @example
 * ```ts
 * const rng = createScriptedRng(4242);
 * rng.nextUint32(); // 4242
 * ```
 */
export function createScriptedRng(seed: number): Prng {
  if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32) {
    throw new RangeError(`seed must be a whole number from 0 to 4294967295, got ${String(seed)}`);
  }
  let counter = 0;
  return {
    nextUint32: () => seed,
    nextInt: (maxExclusive: number) => {
      if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > UINT32) {
        throw new RangeError(`maxExclusive must be a whole number from 1 to 2^32`);
      }
      const value = counter % maxExclusive;
      counter += 1;
      return value;
    },
  };
}
