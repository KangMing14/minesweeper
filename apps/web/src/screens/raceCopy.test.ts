import { describe, expect, it } from 'vitest';
import type { FinishedRace } from '../state/appStore.js';
import { describeRace } from './raceCopy.js';

// M4-T05. The words of a finished race. One case for every way the ghost race can end, and a guard for the
// ways it cannot (the ghost is always a win), so that an unexpected result still gets a sentence.

const view = (overrides: Partial<FinishedRace['view']> = {}): FinishedRace['view'] => ({
  width: 9,
  height: 9,
  status: 'playing',
  cells: [],
  revealedCount: 40,
  flagCount: 0,
  minesRemaining: 10,
  ...overrides,
});

const race = (overrides: Partial<FinishedRace>): FinishedRace => ({
  presetId: 'beginner',
  seed: 1,
  outcome: { winnerIndex: 0, reason: 'faster' },
  you: { outcome: 'won', timeMs: 10_000, safeCellsRevealed: 71, threeBV: 20 },
  ghost: { outcome: 'won', timeMs: 12_345, safeCellsRevealed: 71, threeBV: 20 },
  view: view({ status: 'won', revealedCount: 71 }),
  stuck: false,
  newBest: false,
  ...overrides,
});

describe('describeRace', () => {
  it('you were faster', () => {
    expect(describeRace(race({}))).toEqual({
      headline: 'You beat your ghost',
      detail: 'You cleared the board in 10.000 s, 2.345 s faster than your ghost.',
    });
  });

  it('the ghost was faster and you still finished', () => {
    expect(
      describeRace(
        race({
          outcome: { winnerIndex: 1, reason: 'faster' },
          you: { outcome: 'won', timeMs: 13_000, safeCellsRevealed: 71, threeBV: 20 },
        }),
      ),
    ).toEqual({
      headline: 'Your ghost won',
      detail: 'Your ghost cleared the board in 12.345 s, 0.655 s ahead of you.',
    });
  });

  it('a tie of two wins', () => {
    expect(
      describeRace(
        race({
          outcome: { winnerIndex: null, reason: 'tie' },
          you: { outcome: 'won', timeMs: 12_345, safeCellsRevealed: 71, threeBV: 20 },
        }),
      ),
    ).toEqual({
      headline: 'It’s a tie',
      detail: 'You and your ghost both finished in 12.345 s.',
    });
  });

  it('you hit a mine', () => {
    expect(
      describeRace(
        race({
          outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
          you: { outcome: 'lost', timeMs: 4_000, safeCellsRevealed: 30, threeBV: 20 },
          view: view({ status: 'lost', revealedCount: 30 }),
        }),
      ),
    ).toEqual({
      headline: 'You hit a mine',
      detail: 'Your ghost cleared the board in 12.345 s.',
    });
  });

  it('the ghost finished first while you were still playing', () => {
    expect(
      describeRace(
        race({
          outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
          you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
        }),
      ),
    ).toEqual({
      headline: 'Your ghost finished first',
      detail: 'It cleared the board in 12.345 s, when you had cleared 40 of 71 safe cells.',
    });
  });

  it('counts the safe cells of the difficulty, not of what the final view happens to say', () => {
    // M4-T09. A bare view: its mine and flag counters say nothing about the board, as the counters of a view
    // from another source might not. The total comes from the preset (81 cells, 10 mines: 71 safe).
    const bare = view({ minesRemaining: 0, flagCount: 0 });
    expect(
      describeRace(
        race({
          outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
          you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
          view: bare,
        }),
      ).detail,
    ).toBe('It cleared the board in 12.345 s, when you had cleared 40 of 71 safe cells.');
    // Another difficulty has another total: expert is 30 by 16 with 99 mines, so 381 safe cells.
    expect(
      describeRace(
        race({
          presetId: 'expert',
          outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
          you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
          view: bare,
        }),
      ).detail,
    ).toBe('It cleared the board in 12.345 s, when you had cleared 40 of 381 safe cells.');
  });

  it('your game reached the move limit', () => {
    expect(
      describeRace(
        race({
          stuck: true,
          outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
          you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
        }),
      ),
    ).toEqual({
      headline: 'Your ghost won',
      detail:
        'Your game reached its move limit and couldn’t go on. Your ghost cleared the board in 12.345 s.',
    });
  });

  it('still says something for results a ghost race cannot produce', () => {
    const odd = (outcome: FinishedRace['outcome']): string =>
      describeRace(race({ outcome })).headline;
    expect(odd({ winnerIndex: 0, reason: 'opponent-dnf' })).toBe('You beat your ghost');
    expect(odd({ winnerIndex: 0, reason: 'progress' })).toBe('You beat your ghost');
    expect(odd({ winnerIndex: 1, reason: 'progress' })).toBe('Your ghost got further');
    expect(odd({ winnerIndex: null, reason: 'tie' })).toBe('It’s a tie');
    expect(odd({ winnerIndex: 0, reason: 'forfeit' })).toBe('You beat your ghost');
    expect(odd({ winnerIndex: 1, reason: 'forfeit' })).toBe('Your ghost won');
  });

  it('a tie of two did-not-finish says how far each got', () => {
    expect(
      describeRace(
        race({
          outcome: { winnerIndex: null, reason: 'tie' },
          you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
          ghost: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
          view: view(),
        }),
      ).detail,
    ).toBe('You and your ghost got equally far.');
  });
});
