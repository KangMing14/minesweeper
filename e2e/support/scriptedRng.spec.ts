import { expect, test } from '@playwright/test';
import { createScriptedRng } from './scriptedRng.ts';

// M5-T08. No browser in this file. The test server draws its join codes and seeds from this scripted source
// instead of `crypto.randomInt`, so the tests know the board of every match (the product has no seed
// parameter, on purpose: it would be a way to pick a board once ranked play exists).

const ALPHABET_LENGTH = 31; // `JOIN_CODE_ALPHABET.length` of the server's match manager

test.describe('createScriptedRng', () => {
  test('gives the same seed on every draw', () => {
    const rng = createScriptedRng(4242);
    expect([rng.nextUint32(), rng.nextUint32(), rng.nextUint32()]).toEqual([4242, 4242, 4242]);
  });

  test('stays inside the range it is asked for, also for 1 and for 2^32', () => {
    const rng = createScriptedRng(1);
    for (const max of [1, 2, 31, 1000, 2 ** 32]) {
      for (let i = 0; i < 70; i += 1) {
        const value = rng.nextInt(max);
        expect(Number.isInteger(value) && value >= 0 && value < max).toBe(true);
      }
    }
  });

  test('gives 31 matches in a row 31 different join codes (six draws each)', () => {
    const rng = createScriptedRng(1);
    const codes = new Set<string>();
    for (let match = 0; match < ALPHABET_LENGTH; match += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) code += String(rng.nextInt(ALPHABET_LENGTH)).padStart(2, '0');
      codes.add(code);
    }
    expect(codes.size).toBe(ALPHABET_LENGTH);
  });

  test('refuses a seed that is not a uint32 and a range that is not a whole number from 1 to 2^32', () => {
    expect(() => createScriptedRng(-1)).toThrow(RangeError);
    expect(() => createScriptedRng(2 ** 32)).toThrow(RangeError);
    expect(() => createScriptedRng(1.5)).toThrow(RangeError);
    const rng = createScriptedRng(1);
    for (const bad of [0, -1, 1.5, Number.NaN, 2 ** 32 + 1]) {
      expect(() => rng.nextInt(bad)).toThrow(RangeError);
    }
  });
});
