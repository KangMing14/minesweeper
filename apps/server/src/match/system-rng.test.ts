import { describe, expect, it } from 'vitest';
import { protocolErrorFrame } from './client-errors.js';
import { systemRng } from './system-rng.js';

describe('systemRng', () => {
  it('draws whole numbers inside the ranges the match manager asks for', () => {
    for (let i = 0; i < 200; i++) {
      const u = systemRng.nextUint32();
      expect(Number.isInteger(u) && u >= 0 && u < 2 ** 32).toBe(true);
      const n = systemRng.nextInt(31);
      expect(Number.isInteger(n) && n >= 0 && n < 31).toBe(true);
    }
  });

  it('does not give the same seed every time', () => {
    const seeds = new Set(Array.from({ length: 20 }, () => systemRng.nextUint32()));
    expect(seeds.size).toBeGreaterThan(15);
  });
});

describe('protocolErrorFrame', () => {
  it('cuts a long reason and fills in an empty one', () => {
    const long = protocolErrorFrame('schema', 'x'.repeat(900));
    expect(long.type === 'error' && long.message.length).toBe(500);
    const empty = protocolErrorFrame('schema', '');
    expect(empty.type === 'error' && empty.message).toBe('Invalid message.');
  });
});
