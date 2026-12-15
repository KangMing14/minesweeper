import { PRESETS, createPrng } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { FakeTime, minesOf, planWin, scriptedPrng } from '../../test/matchKit.js';
import { MatchError } from './errors.js';
import type { MatchErrorCode } from './errors.js';
import { JOIN_CODE_ALPHABET, JOIN_CODE_LENGTH, MatchManager } from './match-manager.js';

function setup(overrides: Partial<ConstructorParameters<typeof MatchManager>[0]> = {}) {
  const time = new FakeTime();
  const manager = new MatchManager({
    clock: time,
    timers: time,
    rng: createPrng(7),
    countdownMs: 1000,
    finishedTtlMs: 60_000,
    ...overrides,
  });
  return { time, manager };
}

function expectCode(fn: () => unknown, code: MatchErrorCode): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(MatchError);
    expect((error as MatchError).code).toBe(code);
    return;
  }
  throw new Error(`expected a MatchError with code ${code}, nothing was thrown`);
}

describe('join codes', () => {
  it('are 6 characters from an alphabet without look-alikes', () => {
    expect(JOIN_CODE_LENGTH).toBe(6);
    for (const bad of ['I', 'L', 'O', '0', '1']) expect(JOIN_CODE_ALPHABET).not.toContain(bad);
    const { manager } = setup();
    for (let i = 0; i < 300; i++) {
      const { code } = manager.create('race', 'beginner');
      expect(code).toMatch(/^[A-Z2-9]{6}$/);
      for (const ch of code) expect(JOIN_CODE_ALPHABET).toContain(ch);
    }
    expect(manager.size).toBe(300);
  });

  it('are retried on a collision', () => {
    const length = JOIN_CODE_ALPHABET.length;
    // First match: code of all "index 0", then a seed. Second match: the same code is drawn first, then a new one.
    const script = [
      ...Array<number>(6).fill(0),
      11, // seed of the first match
      ...Array<number>(6).fill(0), // collides
      ...Array<number>(6).fill(1), // free
      22, // seed of the second match
    ];
    const { manager } = setup({ rng: scriptedPrng(script) });
    const first = manager.create('race', 'beginner');
    const second = manager.create('race', 'beginner');
    expect(first.code).toBe(JOIN_CODE_ALPHABET[0]?.repeat(6));
    expect(second.code).toBe(JOIN_CODE_ALPHABET[1 % length]?.repeat(6));
    expect(manager.size).toBe(2);
  });

  it('give up with an error when no free code turns up', () => {
    const { manager } = setup({ rng: scriptedPrng([0]) });
    manager.create('race', 'beginner');
    expectCode(() => manager.create('race', 'beginner'), 'no-free-code');
    expect(manager.size).toBe(1);
  });
});

describe('MatchManager.create', () => {
  it('makes a match in the lobby on the chosen board', () => {
    const { manager } = setup();
    const match = manager.create('race', 'expert');
    expect(match.state).toBe('lobby');
    expect(match.config).toEqual(PRESETS.expert);
    expect(manager.get(match.code)).toBe(match);
  });

  it('refuses a preset that does not exist, including names every object has', () => {
    const { manager } = setup();
    for (const preset of ['huge', '', 'constructor', '__proto__']) {
      expectCode(() => manager.create('race', preset), 'unknown-preset');
    }
    expect(manager.size).toBe(0);
  });

  it('refuses a mode that is not a two-player race', () => {
    const { manager } = setup();
    expectCode(() => manager.create('time-attack', 'beginner'), 'unsupported-mode');
    expect(manager.size).toBe(0);
  });

  it('draws the seed from the injected generator, so the board is the one the engine makes for it', () => {
    const seed = 99;
    const script = [...Array<number>(6).fill(3), seed];
    const { manager, time } = setup({ rng: scriptedPrng(script) });
    const match = manager.create('race', 'beginner');
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    match.ready('B');
    time.advance(1000);
    // The plan is worked out for that seed alone: it wins only if the match played that board.
    for (const index of planWin('beginner', seed)) {
      if (match.state === 'playing') match.apply('A', { type: 'reveal', index });
    }
    expect(match.state).toBe('finished');
    expect(match.result.results[0]?.outcome).toBe('won');
    expect(match.finalView('A').exposedMines).toEqual(minesOf('beginner', seed));
  });

  it('rejects options that cannot work', () => {
    const time = new FakeTime();
    const base = { clock: time, timers: time, rng: createPrng(1) };
    expect(() => new MatchManager({ ...base, finishedTtlMs: -1 })).toThrow(RangeError);
    expect(() => new MatchManager({ ...base, finishedTtlMs: Number.NaN })).toThrow(RangeError);
    expect(() => new MatchManager({ ...base, countdownMs: 0 })).toThrow(RangeError);
  });
});

describe('MatchManager.join, get and remove', () => {
  it('joins by code, in any case, and returns the match', () => {
    const { manager } = setup();
    const created = manager.create('race', 'beginner');
    const joined = manager.join(created.code.toLowerCase(), { id: 'A' });
    expect(joined).toBe(created);
    expect(manager.join(` ${created.code} `, { id: 'B' })).toBe(created);
    expect(created.players.map((p) => p.id)).toEqual(['A', 'B']);
  });

  it('rejects an unknown code and a third player', () => {
    const { manager } = setup();
    const { code } = manager.create('race', 'beginner');
    expectCode(() => manager.join('NOPE22', { id: 'A' }), 'unknown-code');
    expectCode(() => manager.join(42 as never, { id: 'A' }), 'unknown-code');
    manager.join(code, { id: 'A' });
    manager.join(code, { id: 'B' });
    expectCode(() => manager.join(code, { id: 'C' }), 'match-full');
  });

  it('get returns undefined for an unknown code', () => {
    const { manager } = setup();
    expect(manager.get('ZZZZZZ')).toBeUndefined();
  });

  it('remove drops the match, stops its countdown and says whether there was one', () => {
    const { manager, time } = setup();
    const match = manager.create('race', 'beginner');
    manager.join(match.code, { id: 'A' });
    manager.join(match.code, { id: 'B' });
    match.ready('A');
    match.ready('B');
    expect(time.liveTimers).toBe(1);
    expect(manager.remove(match.code)).toBe(true);
    expect(time.liveTimers).toBe(0);
    expect(manager.get(match.code)).toBeUndefined();
    expect(manager.size).toBe(0);
    expect(manager.remove(match.code)).toBe(false);
    time.advance(10_000);
    expect(match.state).toBe('countdown');
  });
});

describe('finished matches', () => {
  function finish(manager: MatchManager, time: FakeTime) {
    const match = manager.create('race', 'beginner');
    manager.join(match.code, { id: 'A' });
    manager.join(match.code, { id: 'B' });
    match.ready('A');
    match.ready('B');
    time.advance(1000);
    return match;
  }

  it('are removed after the TTL, and not before', () => {
    const script = [...Array<number>(6).fill(5), 4242];
    const { manager, time } = setup({ rng: scriptedPrng(script), finishedTtlMs: 60_000 });
    const match = finish(manager, time);
    for (const index of planWin('beginner', 4242)) {
      if (match.state === 'playing') match.apply('A', { type: 'reveal', index });
    }
    expect(match.state).toBe('finished');
    expect(time.liveTimers).toBe(1);
    time.advance(59_999);
    expect(manager.get(match.code)).toBe(match);
    time.advance(1);
    expect(manager.get(match.code)).toBeUndefined();
    expect(time.liveTimers).toBe(0);
  });

  it('removing one by hand cancels its TTL timer', () => {
    const script = [...Array<number>(6).fill(5), 4242];
    const { manager, time } = setup({ rng: scriptedPrng(script) });
    const match = finish(manager, time);
    for (const index of planWin('beginner', 4242)) {
      if (match.state === 'playing') match.apply('A', { type: 'reveal', index });
    }
    expect(time.liveTimers).toBe(1);
    manager.remove(match.code);
    expect(time.liveTimers).toBe(0);
  });

  it('a match that is still going is never removed by the TTL', () => {
    const { manager, time } = setup({ finishedTtlMs: 10 });
    const match = finish(manager, time);
    time.advance(1_000_000);
    expect(manager.get(match.code)).toBe(match);
    expect(match.state).toBe('playing');
  });
});

describe('MatchManager.dispose', () => {
  it('removes every match and leaves no timer behind', () => {
    const { manager, time } = setup();
    for (let i = 0; i < 3; i++) {
      const match = manager.create('race', 'beginner');
      manager.join(match.code, { id: 'A' });
      manager.join(match.code, { id: 'B' });
      match.ready('A');
      match.ready('B');
    }
    expect(time.liveTimers).toBe(3);
    manager.dispose();
    expect(manager.size).toBe(0);
    expect(time.liveTimers).toBe(0);
  });
});
