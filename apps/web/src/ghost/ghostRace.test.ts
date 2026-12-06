import { GhostPlayer, PRESETS, RaceMode, createGame } from '@minesweeper/engine';
import type { GameView } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { lossLog, winLog, winTime } from '../../test/ghostKit.js';
import {
  ghostPlayerResult,
  ghostTimeMs,
  playerResultOf,
  stripLayout,
  unfinishedResult,
} from './ghostRace.js';

// M4-T05. The small pure pieces of the ghost race: what the mini board may show, and how the two sides'
// results are made for `RaceMode.decide`.

describe('ghostTimeMs', () => {
  it('is the time at which the stored win ends', () => {
    const log = winLog(PRESETS.beginner, 42, 100);
    expect(ghostTimeMs(log)).toBe(winTime(log));
  });

  it('is null for a run that did not end in a win', () => {
    expect(ghostTimeMs(lossLog())).toBeNull();
    expect(ghostTimeMs({ ...winLog(), commands: [] })).toBeNull();
  });
});

describe('stripLayout', () => {
  it('removes exposedMines from a finished view and keeps everything else', () => {
    const ghost = new GhostPlayer(winLog());
    const finished = ghost.advanceTo(Infinity);
    expect(finished.exposedMines).toBeDefined();
    const stripped = stripLayout(finished);
    expect('exposedMines' in stripped).toBe(false);
    expect(stripped.cells).toBe(finished.cells);
    expect(stripped.status).toBe('won');
    expect(stripped.revealedCount).toBe(finished.revealedCount);
  });

  it('gives back the very same object when there is nothing to remove, so the renderer can skip it', () => {
    const view: GameView = createGame(PRESETS.beginner, 42).view();
    expect(stripLayout(view)).toBe(view);
  });

  it('is frozen like the views it is made from', () => {
    const finished = new GhostPlayer(winLog()).advanceTo(Infinity);
    expect(Object.isFrozen(stripLayout(finished))).toBe(true);
  });
});

describe('results for decide', () => {
  const mode = new RaceMode('beginner');

  it('makes the ghost’s result from its finished game', () => {
    const ghost = new GhostPlayer(winLog(PRESETS.beginner, 42, 100));
    ghost.advanceTo(Infinity);
    const result = ghostPlayerResult(ghost);
    expect(result).toEqual({
      outcome: 'won',
      timeMs: ghost.result()?.timeMs,
      safeCellsRevealed: ghost.result()?.safeCellsRevealed,
      threeBV: ghost.result()?.threeBV,
    });
  });

  it('scores a ghost that has not ended as a did-not-finish with its progress', () => {
    const ghost = new GhostPlayer(winLog());
    expect(ghostPlayerResult(ghost)).toEqual({
      outcome: 'lost',
      timeMs: null,
      safeCellsRevealed: ghost.progress(),
      threeBV: 0,
    });
  });

  it('makes the player’s result from the engine’s record', () => {
    const game = new GhostPlayer(winLog(PRESETS.beginner, 42, 100));
    game.advanceTo(Infinity);
    const record = game.result();
    if (record === undefined) throw new Error('the log must end');
    expect(playerResultOf(record)).toEqual({
      outcome: 'won',
      timeMs: record.timeMs,
      safeCellsRevealed: record.safeCellsRevealed,
      threeBV: record.threeBV,
    });
  });

  it('makes an unfinished player’s result from the view and the shared 3BV', () => {
    const view = createGame(PRESETS.beginner, 42).view();
    expect(unfinishedResult(view, 33)).toEqual({
      outcome: 'lost',
      timeMs: null,
      safeCellsRevealed: view.revealedCount,
      threeBV: 33,
    });
  });

  it('feeds decide: faster wins, slower loses, an unfinished player loses to a won ghost', () => {
    const ghost = new GhostPlayer(winLog(PRESETS.beginner, 42, 100));
    ghost.advanceTo(Infinity);
    const g = ghostPlayerResult(ghost);
    const faster = { ...g, timeMs: (g.timeMs ?? 0) - 1 };
    expect(mode.decide([faster, g])).toEqual({ winnerIndex: 0, reason: 'faster' });
    expect(
      mode.decide([unfinishedResult(createGame(PRESETS.beginner, 42).view(), g.threeBV), g]),
    ).toEqual({
      winnerIndex: 1,
      reason: 'opponent-dnf',
    });
  });
});
