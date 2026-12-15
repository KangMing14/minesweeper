import { describe, expect, it } from 'vitest';
import { MatchError } from './errors.js';

describe('MatchError', () => {
  it('carries a code and a message', () => {
    const error = new MatchError('match-full', 'the match already has two players');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('MatchError');
    expect(error.code).toBe('match-full');
    expect(error.message).toBe('the match already has two players');
  });
});
