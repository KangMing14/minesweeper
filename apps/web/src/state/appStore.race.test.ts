import { PRESETS } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { winLog } from '../../test/ghostKit.js';
import { createAppStore, type FinishedRace } from './appStore.js';

// M4-T05. The store side of the ghost race: the board of a race is the ghost's board, so no seed is drawn.

const finishedRace = (overrides: Partial<FinishedRace> = {}): FinishedRace => ({
  presetId: 'beginner',
  seed: 42,
  outcome: { winnerIndex: 0, reason: 'faster' },
  you: { outcome: 'won', timeMs: 900, safeCellsRevealed: 71, threeBV: 20 },
  ghost: { outcome: 'won', timeMs: 1000, safeCellsRevealed: 71, threeBV: 20 },
  view: {
    width: 9,
    height: 9,
    status: 'won',
    cells: [],
    revealedCount: 71,
    flagCount: 0,
    minesRemaining: 10,
  },
  stuck: false,
  newBest: false,
  ...overrides,
});

describe('the ghost race in the app store', () => {
  it('starts a race on the ghost’s own seed and draws no seed', () => {
    let drawn = 0;
    const store = createAppStore({ newSeed: () => (drawn += 1) });
    const log = winLog(PRESETS.beginner, 42);
    expect(store.getState().startRace('beginner', log)).toBe(true);
    const state = store.getState();
    expect(state.screen).toBe('race');
    expect(state.presetId).toBe('beginner');
    expect(state.seed).toBe(42);
    expect(state.raceGhost).toBe(log);
    expect(state.gameId).toBe(1);
    expect(drawn).toBe(0);
  });

  it('refuses an unknown preset and a log of another board without changing anything', () => {
    const store = createAppStore();
    expect(store.getState().startRace('huge' as 'beginner', winLog())).toBe(false);
    expect(store.getState().startRace('expert', winLog(PRESETS.beginner, 42))).toBe(false);
    expect(store.getState().screen).toBe('menu');
    expect(store.getState().gameId).toBe(0);
  });

  it('finishes a race once, and keeps the first result if it is reported twice', () => {
    const store = createAppStore();
    store.getState().startRace('beginner', winLog());
    const first = finishedRace({ newBest: true });
    expect(store.getState().finishRace(first)).toBe(true);
    expect(store.getState().screen).toBe('raceResult');
    expect(store.getState().finishedRace).toBe(first);
    expect(store.getState().finishRace(finishedRace())).toBe(false);
    expect(store.getState().finishedRace).toBe(first);
  });

  it('races again from the result with a new gameId, and leaves by the menu', () => {
    const store = createAppStore();
    const log = winLog();
    store.getState().startRace('beginner', log);
    store.getState().finishRace(finishedRace());
    const faster = winLog(PRESETS.beginner, 42, 50);
    expect(store.getState().startRace('beginner', faster)).toBe(true);
    expect(store.getState().gameId).toBe(2);
    expect(store.getState().raceGhost).toBe(faster);
    expect(store.getState().finishedRace).toBeNull();
    expect(store.getState().toMenu()).toBe(true);
    const state = store.getState();
    expect([state.screen, state.presetId, state.seed, state.raceGhost, state.finishedRace]).toEqual(
      ['menu', null, null, null, null],
    );
  });

  it('does not let the solo actions act on a race', () => {
    const store = createAppStore();
    store.getState().startRace('beginner', winLog());
    expect(store.getState().newGame()).toBe(false);
    expect(store.getState().retryGame()).toBe(false);
    expect(store.getState().screen).toBe('race');
  });

  it('a solo game clears the race fields', () => {
    const store = createAppStore({ newSeed: () => 7 });
    store.getState().startRace('beginner', winLog());
    store.getState().toMenu();
    store.getState().startGame('beginner');
    expect(store.getState().raceGhost).toBeNull();
    expect(store.getState().finishedRace).toBeNull();
  });
});
