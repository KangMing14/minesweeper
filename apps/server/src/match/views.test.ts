import type { GameEvent, GameView } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { toDeltaEvent, toLiveView } from './views.js';

describe('toDeltaEvent', () => {
  it('removes the mine index from a loss', () => {
    const lost: GameEvent = { type: 'gameLost', t: 120, mineIndex: 33 };
    const delta = toDeltaEvent(lost);
    expect(delta).toEqual({ type: 'gameLost', t: 120 });
    expect(Object.keys(delta)).toEqual(['type', 't']);
    expect(JSON.stringify(delta)).not.toContain('33');
  });

  it('passes every other event through', () => {
    const events: GameEvent[] = [
      { type: 'cellsRevealed', cells: [{ index: 4, value: 1 }] },
      { type: 'flagToggled', index: 2, flagged: true },
      { type: 'gameWon', t: 9 },
    ];
    for (const event of events) expect(toDeltaEvent(event)).toEqual(event);
  });
});

describe('toLiveView', () => {
  const view: GameView = {
    width: 2,
    height: 1,
    status: 'lost',
    cells: [{ state: 'hidden' }, { state: 'revealed', value: 1 }],
    revealedCount: 1,
    flagCount: 0,
    minesRemaining: 1,
    exposedMines: [0],
    explodedMine: 0,
  };

  it('keeps the player-visible fields and drops both layout fields, at any status', () => {
    const live = toLiveView(view);
    expect(Object.keys(live).sort()).toEqual(
      ['cells', 'flagCount', 'height', 'minesRemaining', 'revealedCount', 'status', 'width'].sort(),
    );
    expect(live.status).toBe('lost');
    expect(live.cells).toEqual(view.cells);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(toLiveView(view))).toBe(true);
  });
});
