import { describe, expect, it } from 'vitest';
import { Board } from './board.js';
import type { Command } from './command.js';
import { PRESETS } from './config.js';
import { Game } from './game.js';
import { replay, type ReplayLog } from './replay.js';
import { createGame } from './create-game.js';

// M4-T12 (ADR-018). `GameView.explodedMine` is the mine that ended a lost game: the `mineIndex` of the
// `gameLost` event, present only for 'lost' and always together with `exposedMines`.

const reveal = (index: number, t = 0): Command => ({ type: 'reveal', index, t });
const flag = (index: number, t = 0): Command => ({ type: 'flag', index, t });
const chord = (index: number, t = 0): Command => ({ type: 'chord', index, t });

// M . .
// . . .
// . . M
const diagonal = (): Board => new Board({ width: 3, height: 3, mineCount: 2 }, [0, 8]);

describe('GameView.explodedMine: presence', () => {
  it('is absent in a ready game', () => {
    const view = new Game(diagonal()).view();
    expect('explodedMine' in view).toBe(false);
    expect(view.explodedMine).toBeUndefined();
  });

  it('is absent while the game is playing', () => {
    const game = new Game(diagonal());
    game.apply(reveal(4));
    const view = game.view();
    expect(view.status).toBe('playing');
    expect('explodedMine' in view).toBe(false);
  });

  it('is absent in a won game, which does have exposedMines', () => {
    const game = new Game(new Board({ width: 2, height: 1, mineCount: 1 }, [0]));
    game.apply(reveal(1, 5));
    const view = game.view();
    expect(view.status).toBe('won');
    expect(view.exposedMines).toEqual([0]);
    expect('explodedMine' in view).toBe(false);
  });

  it('is absent in a game that the opening won at creation', () => {
    const game = createGame({ width: 1, height: 1, mineCount: 0 }, 1);
    expect(game.view().status).toBe('won');
    expect('explodedMine' in game.view()).toBe(false);
  });
});

describe('GameView.explodedMine: a loss', () => {
  it('is the clicked mine after a plain reveal, and one of exposedMines', () => {
    const game = new Game(diagonal());
    const events = game.apply(reveal(8, 40));
    expect(events).toEqual([{ type: 'gameLost', t: 40, mineIndex: 8 }]);
    const view = game.view();
    expect(view.status).toBe('lost');
    expect(view.explodedMine).toBe(8);
    expect(view.exposedMines).toContain(8);
  });

  it('is the mine the chord reached, which the player did not click', () => {
    const game = new Game(diagonal());
    game.apply(reveal(4)); // shows 2
    game.apply(flag(1)); // wrong flags
    game.apply(flag(3));
    const events = game.apply(chord(4, 90));
    const lost = events.find((event) => event.type === 'gameLost');
    expect(lost).toEqual({ type: 'gameLost', t: 90, mineIndex: 0 });
    const view = game.view();
    expect(view.explodedMine).toBe(0); // the lowest mine reached; the player clicked cell 4
    expect(view.explodedMine).toBe(lost?.type === 'gameLost' ? lost.mineIndex : -1);
    expect(view.exposedMines).toEqual([0, 8]);
  });

  it('leaves the cell hidden and the counts as they were', () => {
    const game = new Game(diagonal());
    game.apply(reveal(4));
    const before = game.view();
    game.apply(reveal(0, 1));
    const view = game.view();
    expect(view.cells[0]).toEqual({ state: 'hidden' });
    expect(view.revealedCount).toBe(before.revealedCount);
    expect(view.flagCount).toBe(before.flagCount);
    expect(view.minesRemaining).toBe(before.minesRemaining);
  });

  it('keeps the field after the end: later commands change nothing', () => {
    const game = new Game(diagonal());
    game.apply(reveal(8));
    const first = game.view();
    game.apply(reveal(0));
    game.apply(flag(1));
    expect(game.view()).toEqual(first);
    expect(game.view().explodedMine).toBe(8);
  });

  it('is a frozen view', () => {
    const game = new Game(diagonal());
    game.apply(reveal(8));
    expect(Object.isFrozen(game.view())).toBe(true);
  });

  it('is on the first command of a game, as on a board with an opening', () => {
    const game = createGame(PRESETS.beginner, 7);
    const mine = createGame(PRESETS.beginner, 7).view();
    expect(mine.status).toBe('ready');
    // Find a mine through a throwaway game that is lost by trying cells until one explodes.
    const probe = createGame(PRESETS.beginner, 7);
    let hit: number | undefined;
    for (let i = 0; i < 81 && hit === undefined; i++) {
      const events = probe.apply(reveal(i, i));
      const lost = events.find((event) => event.type === 'gameLost');
      if (lost?.type === 'gameLost') hit = lost.mineIndex;
    }
    expect(hit).toBeDefined();
    game.apply(reveal(hit ?? 0, 0));
    expect(game.view().explodedMine).toBe(hit);
  });
});

describe('GameView.explodedMine: replay', () => {
  it('replay(log).view() equals the live view, field included', () => {
    const live = createGame(PRESETS.beginner, 99);
    const probe = createGame(PRESETS.beginner, 99);
    let t = 0;
    for (let i = 0; i < 81 && live.view().status !== 'lost'; i++) {
      t += 3;
      probe.apply(reveal(i, t));
      live.apply(reveal(i, t));
    }
    expect(live.view().status).toBe('lost');
    const log: ReplayLog = {
      version: 1,
      config: PRESETS.beginner,
      seed: 99,
      commands: live.log(),
    };
    const replayed = replay(log).view();
    expect(replayed.explodedMine).toBeDefined();
    expect(replayed).toEqual(live.view());
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(live.view()));
  });
});
