import { describe, expect, it } from 'vitest';
import type { RemoteMatchResult } from '../../session/RemoteSession.js';
import {
  describeClientError,
  describeConnectFailure,
  describeOnlineResult,
  describeRoundTrip,
} from './lobbyCopy.js';

// M5-T07. The words of the online flow, in one place so a test can pin every case. Errors say what happened
// and what to do (/ux-copy); the result is worded from the player's seat, because `MatchOutcome.reason` was
// written for the match and not for a person.

describe('describeClientError', () => {
  const CODES = [
    'unknown-code',
    'match-full',
    'already-joined',
    'already-in-match',
    'unknown-preset',
    'unsupported-mode',
    'no-free-code',
    'protocol-mismatch',
    'illegal-state',
    'hello-required',
    'not-in-match',
    'connection-closed',
    'invalid-json',
    'oversize',
    'unknown-type',
    'schema',
    'bad-sequence',
    'bad-command',
    'run-over',
  ];

  it('has a sentence for every code the server and the session can send', () => {
    const seen = new Set<string>();
    for (const code of CODES) {
      const text = describeClientError(code, '');
      expect(text.length, code).toBeGreaterThan(10);
      expect(text, code).toMatch(/[.?]$/);
      seen.add(text);
    }
    // Different problems are not worded the same, except the ones that need the same fix (reload the page).
    expect(seen.size).toBeGreaterThanOrEqual(CODES.length - 5);
  });

  it('says what to do for a wrong code and a full match', () => {
    expect(describeClientError('unknown-code', '')).toMatch(/check the code/i);
    expect(describeClientError('match-full', '')).toMatch(/two players/i);
    expect(describeClientError('match-full', '')).toMatch(/new code/i);
  });

  it('tells the player to reload when the page and the server do not match', () => {
    expect(describeClientError('protocol-mismatch', '')).toMatch(/reload/i);
  });

  it('does not repeat the server text for a code it knows, and uses it for one it does not', () => {
    expect(describeClientError('unknown-code', 'internal detail 7f3a')).not.toContain('7f3a');
    expect(describeClientError('something-new', 'The server says hello.')).toBe(
      'The server says hello.',
    );
    expect(describeClientError('something-new', '')).toMatch(/something went wrong/i);
  });
});

describe('describeConnectFailure', () => {
  it('names the address and the two usual causes', () => {
    const text = describeConnectFailure(
      'ws://192.168.1.20:3000/ws',
      'could not connect to the server',
    );
    expect(text).toContain('192.168.1.20:3000');
    expect(text).toMatch(/running/i);
    expect(text).toMatch(/ALLOWED_ORIGINS/);
  });

  it('says plainly when the address itself is wrong', () => {
    expect(describeConnectFailure('nope', 'not a valid server address')).toMatch(/isn’t a valid/);
  });
});

const entry = (
  outcome: 'won' | 'lost' | 'forfeit',
  timeMs: number | null,
  safeCellsRevealed: number,
): RemoteMatchResult['results'][number] => ({ outcome, timeMs, safeCellsRevealed, threeBV: 9 });

function match(
  winnerIndex: 0 | 1 | null,
  reason: RemoteMatchResult['outcome']['reason'],
  results: RemoteMatchResult['results'],
  you: 0 | 1 | undefined,
  ownStatus: 'playing' | 'lost' | 'won' = 'playing',
): RemoteMatchResult {
  return {
    outcome: { winnerIndex, reason },
    results,
    you,
    view: {
      width: 3,
      height: 3,
      status: ownStatus,
      cells: [],
      revealedCount: 0,
      flagCount: 0,
      minesRemaining: 1,
    },
  };
}

describe('describeOnlineResult', () => {
  it('a faster win', () => {
    const copy = describeOnlineResult(
      match(0, 'faster', [entry('won', 12_300, 80), entry('won', 15_800, 80)], 0),
    );
    expect(copy.headline).toBe('You won');
    expect(copy.detail).toBe(
      'You cleared the board in 12.300 s, 3.500 s faster than the other player.',
    );
  });

  it('seen from the other seat the same match is a loss', () => {
    const copy = describeOnlineResult(
      match(0, 'faster', [entry('won', 12_300, 80), entry('won', 15_800, 80)], 1),
    );
    expect(copy.headline).toBe('The other player won');
    expect(copy.detail).toBe('They cleared the board in 12.300 s, 3.500 s ahead of you.');
  });

  it('a win while the other player did not finish says so, without guessing why', () => {
    // The recipient cannot tell a mine from being cut off: the results say `lost`/no time for both.
    const copy = describeOnlineResult(
      match(0, 'opponent-dnf', [entry('won', 9_000, 80), entry('lost', null, 20)], 0, 'won'),
    );
    expect(copy).toEqual({
      headline: 'You won',
      detail: 'You cleared the board in 9.000 s. The other player didn’t finish.',
    });
    expect(
      describeOnlineResult(
        match(0, 'opponent-dnf', [entry('won', 9_000, 80), entry('lost', null, 20)], 1),
      ).headline,
    ).toBe('The other player won');
  });

  it('hitting a mine against a finisher says so, with the finisher’s time', () => {
    const copy = describeOnlineResult(
      match(1, 'opponent-dnf', [entry('lost', null, 12), entry('won', 20_000, 80)], 0, 'lost'),
    );
    expect(copy.headline).toBe('You hit a mine');
    expect(copy.detail).toBe('The other player cleared the board in 20.000 s.');
  });

  it('being cut off by the other player’s win is not a mine: the board is still in play', () => {
    const copy = describeOnlineResult(
      match(1, 'opponent-dnf', [entry('lost', null, 30), entry('won', 20_000, 80)], 0, 'playing'),
    );
    expect(copy.headline).toBe('The other player won');
    expect(copy.detail).toBe(
      'They cleared the board in 20.000 s, when you had cleared 30 safe cells.',
    );
  });

  it('two mines are decided by progress', () => {
    expect(
      describeOnlineResult(
        match(0, 'progress', [entry('lost', null, 30), entry('lost', null, 12)], 0),
      ),
    ).toEqual({
      headline: 'You won',
      detail: 'You both hit a mine, and you had cleared more of the board.',
    });
    expect(
      describeOnlineResult(
        match(1, 'progress', [entry('lost', null, 30), entry('lost', null, 31)], 0),
      ).headline,
    ).toBe('The other player won');
  });

  it('a tie', () => {
    expect(
      describeOnlineResult(
        match(null, 'tie', [entry('won', 5_000, 80), entry('won', 5_000, 80)], 0),
      ),
    ).toEqual({ headline: 'It’s a tie', detail: 'You both finished in 5.000 s.' });
    expect(
      describeOnlineResult(
        match(null, 'tie', [entry('lost', null, 30), entry('lost', null, 30)], 1),
      ).detail,
    ).toBe('You both hit a mine and got equally far.');
  });

  it('a forfeit', () => {
    expect(
      describeOnlineResult(
        match(0, 'forfeit', [entry('won', null, 3), entry('forfeit', null, 3)], 0),
      ).detail,
    ).toBe('The other player left the match.');
  });

  it('says something sensible when the seat is not known', () => {
    expect(
      describeOnlineResult(
        match(0, 'faster', [entry('won', 1_000, 80), entry('won', 2_000, 80)], undefined),
      ),
    ).toEqual({
      headline: 'The match is over',
      detail: 'The server didn’t say which result is yours.',
    });
  });
});

describe('describeRoundTrip (M5-T08)', () => {
  it('names the median, the 95th percentile, the slowest and the number of commands, to a tenth of a millisecond', () => {
    expect(describeRoundTrip({ count: 14, p50Ms: 3.24, p95Ms: 7.06, maxMs: 9 })).toBe(
      'Round trip to the server: median 3.2 ms, 95th percentile 7.1 ms, slowest 9.0 ms, over 14 commands.',
    );
  });

  it('says "command" for one', () => {
    expect(describeRoundTrip({ count: 1, p50Ms: 12, p95Ms: 12, maxMs: 12 })).toBe(
      'Round trip to the server: median 12.0 ms, 95th percentile 12.0 ms, slowest 12.0 ms, over 1 command.',
    );
  });
});
