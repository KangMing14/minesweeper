import { createGame } from '@minesweeper/engine';
import type { BoardConfig, Game, GameView } from '@minesweeper/engine';
import type { DeltaEvent, FinishedGameView } from '@minesweeper/protocol';
import { describe, expect, it } from 'vitest';
import { boardFacts } from '../../test/sessionKit.js';
import { liveViewOf, toDelta } from '../../test/remoteKit.js';
import { ViewMirror } from './ViewMirror.js';

const CONFIG: BoardConfig = { width: 6, height: 6, mineCount: 5 };
const SEED = 11;

/** A mirror and the engine game it follows, so every step can be compared with the real thing. */
function setup(): { mirror: ViewMirror; game: Game; t: { value: number } } {
  const game = createGame(CONFIG, SEED);
  return { mirror: new ViewMirror(CONFIG, liveViewOf(game.view())), game, t: { value: 0 } };
}

/** Plays one command on the game and gives its events as the server would send them. */
function play(
  game: Game,
  t: { value: number },
  type: 'reveal' | 'flag' | 'chord',
  index: number,
): DeltaEvent[] {
  t.value += 10;
  return game.apply({ type, index, t: t.value }).map(toDelta);
}

/** The view without the layout fields: what a mirror that has only seen deltas can know. */
function live(view: GameView): GameView {
  return liveViewOf(view);
}

describe('ViewMirror', () => {
  it('starts from the view of `started`', () => {
    const { mirror, game } = setup();
    expect(mirror.view()).toEqual(live(game.view()));
    expect(mirror.view().status).toBe('ready');
    expect(mirror.view().revealedCount).toBeGreaterThan(0);
  });

  it('applies the events of every command so that it equals the engine view, until the end', () => {
    const { mirror, game, t } = setup();
    const { safe, mines } = boardFacts(CONFIG, SEED);
    let seq = 0;
    for (const index of safe) {
      seq += 1;
      mirror.apply(seq, play(game, t, 'reveal', index));
      expect(mirror.view()).toEqual(live(game.view()));
    }
    expect(mirror.view().status).toBe('won');
    // Nothing in the mirror knows a mine: it has only seen deltas.
    expect(mirror.view()).not.toHaveProperty('exposedMines');
    expect(mirror.view()).not.toHaveProperty('explodedMine');
    expect(mines.length).toBe(5);
  });

  it('follows a loss from an event that has no mine index', () => {
    const { mirror, game, t } = setup();
    const { mines } = boardFacts(CONFIG, SEED);
    const events = play(game, t, 'reveal', mines[0] as number);
    expect(events).toEqual([{ type: 'gameLost', t: 10 }]);
    mirror.apply(1, events);
    expect(mirror.view().status).toBe('lost');
    expect(mirror.view()).toEqual(live(game.view()));
    expect(mirror.view()).not.toHaveProperty('exposedMines');
    expect(mirror.view()).not.toHaveProperty('explodedMine');
  });

  it('returns the same frozen object while nothing changes, and a new one when something does', () => {
    const { mirror, game, t } = setup();
    const first = mirror.view();
    expect(mirror.view()).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.cells)).toBe(true);
    const { safe } = boardFacts(CONFIG, SEED);
    const hidden = safe.find((i) => first.cells[i]?.state === 'hidden') as number;
    mirror.apply(1, play(game, t, 'reveal', hidden));
    expect(mirror.view()).not.toBe(first);
    expect(first.revealedCount).toBeLessThan(mirror.view().revealedCount);
  });

  it('counts flags and mines remaining, and treats a repeated server event as the same fact', () => {
    const { mirror, game, t } = setup();
    const hidden = mirror.view().cells.findIndex((c) => c.state === 'hidden');
    const events = play(game, t, 'flag', hidden);
    mirror.apply(1, events);
    expect(mirror.view().flagCount).toBe(1);
    expect(mirror.view().minesRemaining).toBe(CONFIG.mineCount - 1);
    expect(mirror.view().status).toBe('playing');
    mirror.apply(1, events);
    expect(mirror.view().flagCount).toBe(1);
  });

  describe('flags placed here before the server has answered', () => {
    it('shows the flag at once and announces it once, not again when the server confirms it', () => {
      const { mirror, game, t } = setup();
      const hidden = mirror.view().cells.findIndex((c) => c.state === 'hidden');
      const local = mirror.flagLocally(1, hidden);
      expect(local).toEqual({ type: 'flagToggled', index: hidden, flagged: true });
      expect(mirror.view().cells[hidden]).toEqual({ state: 'flagged' });
      expect(mirror.view().flagCount).toBe(1);
      expect(mirror.view().status).toBe('playing');
      const announced = mirror.apply(1, play(game, t, 'flag', hidden));
      expect(announced).toEqual([]);
      expect(mirror.view()).toEqual(live(game.view()));
    });

    it('takes a second local toggle of the same cell back off', () => {
      const { mirror } = setup();
      const hidden = mirror.view().cells.findIndex((c) => c.state === 'hidden');
      mirror.flagLocally(1, hidden);
      expect(mirror.flagLocally(2, hidden)).toEqual({
        type: 'flagToggled',
        index: hidden,
        flagged: false,
      });
      expect(mirror.view().cells[hidden]).toEqual({ state: 'hidden' });
    });

    it('does nothing for a revealed cell, as the server will', () => {
      const { mirror } = setup();
      const revealed = mirror.view().cells.findIndex((c) => c.state === 'revealed');
      expect(mirror.flagLocally(1, revealed)).toBeUndefined();
      expect(mirror.view().flagCount).toBe(0);
    });

    it('takes the flag back when the server did not accept it, and says so', () => {
      const { mirror, game, t } = setup();
      // A flag on a cell that an earlier, pipelined reveal opens: the server's flag command is then a no-op.
      const { safe } = boardFacts(CONFIG, SEED);
      const target = safe.find((i) => mirror.view().cells[i]?.state === 'hidden') as number;
      const opened = play(game, t, 'reveal', target);
      mirror.flagLocally(2, target);
      expect(mirror.view().cells[target]).toEqual({ state: 'flagged' });
      const first = mirror.apply(1, opened);
      expect(mirror.view().cells[target]?.state).toBe('revealed');
      expect(first.map((e) => e.type)).toEqual(['cellsRevealed']);
      expect(play(game, t, 'flag', target)).toEqual([]);
      const second = mirror.apply(2, []);
      expect(second).toEqual([]);
      expect(mirror.view()).toEqual(live(game.view()));
    });

    it('drops pending flags when the game ends, because the server will refuse them', () => {
      const { mirror, game, t } = setup();
      const { mines } = boardFacts(CONFIG, SEED);
      const hidden = mirror
        .view()
        .cells.findIndex((c, i) => c.state === 'hidden' && !mines.includes(i));
      mirror.flagLocally(2, hidden);
      const events = play(game, t, 'reveal', mines[0] as number);
      mirror.apply(1, events);
      expect(mirror.view().status).toBe('lost');
      expect(mirror.view().cells[hidden]).toEqual({ state: 'hidden' });
    });
  });

  it('ignores events that name a cell outside the board', () => {
    const { mirror } = setup();
    const before = mirror.view();
    mirror.apply(1, [
      { type: 'cellsRevealed', cells: [{ index: 999, value: 1 }] },
      { type: 'flagToggled', index: -1, flagged: true },
    ]);
    expect(mirror.view()).toEqual(before);
  });

  describe('adopting the final view', () => {
    const final: FinishedGameView = {
      width: 6,
      height: 6,
      status: 'playing',
      cells: [],
      revealedCount: 0,
      flagCount: 0,
      minesRemaining: 5,
      exposedMines: [1, 2, 3, 4, 5],
    };

    it('returns the server view unchanged, with the layout fields it carries', () => {
      const { mirror } = setup();
      const view: FinishedGameView = { ...final, cells: [...mirror.view().cells] };
      mirror.adopt(view);
      expect(mirror.view()).toBe(view);
      expect(mirror.view().exposedMines).toEqual([1, 2, 3, 4, 5]);
    });

    it('ignores deltas afterwards', () => {
      const { mirror, game, t } = setup();
      const view: FinishedGameView = { ...final, cells: [...mirror.view().cells] };
      mirror.adopt(view);
      const hidden = view.cells.findIndex((c) => c.state === 'hidden');
      expect(mirror.apply(1, play(game, t, 'flag', hidden))).toEqual([]);
      expect(mirror.flagLocally(2, hidden)).toBeUndefined();
      expect(mirror.view()).toBe(view);
    });
  });

  it('starts finished when the opening already clears the board', () => {
    const tiny: BoardConfig = { width: 1, height: 1, mineCount: 0 };
    const game = createGame(tiny, 1);
    const mirror = new ViewMirror(tiny, liveViewOf(game.view()));
    expect(mirror.view().status).toBe('won');
    expect(mirror.flagLocally(1, 0)).toBeUndefined();
  });
});
