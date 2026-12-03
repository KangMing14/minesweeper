import { describe, expect, it } from 'vitest';
import { InvalidBoardConfigError, PRESETS, SeededBoardGenerator, createGame } from '../index.js';
import type { BoardConfig, Game } from '../index.js';
import { ModeGames } from './mode-games.js';

// M4-T02: the helper that TimeAttackMode and RaceMode share. It builds games through a generator that changes
// nothing and notes the board's 3BV, and it scores a player's game (developer decision of 2026-12-02, option B).

const SMALL: BoardConfig = { width: 6, height: 6, mineCount: 6 };
const SEEDS = [0, 1, 7, 42, 1234, 4294967295];

/** Reveals every safe cell in index order, from the plain generator's board, so the game is won. */
function playToWin(game: Game, config: BoardConfig, seed: number): void {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  let t = 0;
  for (let index = 0; index < config.width * config.height; index += 1) {
    if (board.isMine(index) || game.view().cells[index]?.state === 'revealed') continue;
    t += 10;
    game.apply({ type: 'reveal', index, t });
  }
}

/** Reveals the lowest-index mine at `t`, so the game is lost. */
function playToLoss(game: Game, config: BoardConfig, seed: number, t: number): void {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  for (let index = 0; index < config.width * config.height; index += 1) {
    if (board.isMine(index)) {
      game.apply({ type: 'reveal', index, t });
      return;
    }
  }
  throw new Error('test setup: the board has no mine');
}

/** The 3BV of a board, read the way a finished game reports it: from a plain twin that is played to its end. */
function expectedThreeBV(config: BoardConfig, seed: number): number {
  const twin = createGame(config, seed);
  playToLoss(twin, config, seed, 1);
  const result = twin.result();
  if (result === undefined) throw new Error('test setup: the twin did not end');
  return result.threeBV;
}

describe('ModeGames.create', () => {
  it('builds exactly the game that the engine builds for the same config and seed', () => {
    const games = new ModeGames();
    for (const config of [SMALL, PRESETS.beginner, PRESETS.expert]) {
      for (const seed of SEEDS) {
        const mine = games.create(config, seed);
        const plain = createGame(config, seed);
        expect(mine.view()).toEqual(plain.view());
        // Same opening is not enough: play both to the same end and compare everything they expose.
        playToWin(mine, config, seed);
        playToWin(plain, config, seed);
        expect(mine.view()).toEqual(plain.view());
        expect(mine.result()).toEqual(plain.result());
        expect(mine.log()).toEqual(plain.log());
      }
    }
  });

  it('passes a bad config and a bad seed through unchanged and records nothing', () => {
    const games = new ModeGames();
    expect(() => games.create({ width: 0, height: 3, mineCount: 0 }, 1)).toThrow(
      InvalidBoardConfigError,
    );
    expect(() => games.create(SMALL, -1)).toThrow(RangeError);
    expect(() => games.create(SMALL, -1)).toThrow(/^seed/);
  });
});

describe('ModeGames.score', () => {
  it('scores a game that has not ended as a did-not-finish, with the recorded 3BV', () => {
    const games = new ModeGames();
    for (const seed of SEEDS) {
      const game = games.create(SMALL, seed);
      expect(games.score(game)).toEqual({
        outcome: 'lost',
        timeMs: null,
        safeCellsRevealed: game.view().revealedCount,
        threeBV: expectedThreeBV(SMALL, seed),
      });
    }
  });

  it('keeps counting the progress of a running game', () => {
    const games = new ModeGames();
    const game = games.create(PRESETS.beginner, 42);
    const before = games.score(game).safeCellsRevealed;
    const { board } = new SeededBoardGenerator().generate(PRESETS.beginner, 42);
    const safe = [...Array(81).keys()].find(
      (i) => !board.isMine(i) && game.view().cells[i]?.state === 'hidden',
    ) as number;
    game.apply({ type: 'reveal', index: safe, t: 5 });
    expect(game.view().status).toBe('playing');
    const after = games.score(game);
    expect(after.safeCellsRevealed).toBe(game.view().revealedCount);
    expect(after.safeCellsRevealed).toBeGreaterThan(before);
    expect(after.outcome).toBe('lost');
    expect(after.timeMs).toBeNull();
  });

  it('scores a won game from its result', () => {
    const games = new ModeGames();
    const game = games.create(SMALL, 1234);
    playToWin(game, SMALL, 1234);
    const result = game.result();
    expect(result?.outcome).toBe('won');
    expect(games.score(game)).toEqual({
      outcome: 'won',
      timeMs: result?.timeMs,
      safeCellsRevealed: result?.safeCellsRevealed,
      threeBV: result?.threeBV,
    });
    expect(games.score(game).threeBV).toBe(expectedThreeBV(SMALL, 1234));
  });

  it('scores a lost game with the time of the losing command, not as a did-not-finish', () => {
    const games = new ModeGames();
    const game = games.create(SMALL, 7);
    playToLoss(game, SMALL, 7, 321);
    const score = games.score(game);
    expect(score.outcome).toBe('lost');
    expect(score.timeMs).toBe(321);
    expect(score.safeCellsRevealed).toBe(game.view().revealedCount);
    expect(score.threeBV).toBe(expectedThreeBV(SMALL, 7));
  });

  it('scores a board that the opening already cleared as a win at time 0', () => {
    const games = new ModeGames();
    const game = games.create({ width: 1, height: 1, mineCount: 0 }, 5);
    expect(game.view().status).toBe('won');
    expect(games.score(game)).toEqual({
      outcome: 'won',
      timeMs: 0,
      safeCellsRevealed: 1,
      threeBV: 1,
    });
  });

  it('scores a forfeit with no time, for a running game and for a finished one', () => {
    const games = new ModeGames();
    const running = games.create(SMALL, 42);
    expect(games.score(running, true)).toEqual({
      outcome: 'forfeit',
      timeMs: null,
      safeCellsRevealed: running.view().revealedCount,
      threeBV: expectedThreeBV(SMALL, 42),
    });
    const won = games.create(SMALL, 1234);
    playToWin(won, SMALL, 1234);
    const forfeited = games.score(won, true);
    expect(forfeited.outcome).toBe('forfeit');
    expect(forfeited.timeMs).toBeNull();
    expect(forfeited.threeBV).toBe(won.result()?.threeBV);
  });

  it('refuses to guess the 3BV of a running game it did not build', () => {
    const games = new ModeGames();
    const foreign = createGame(SMALL, 42);
    expect(() => games.score(foreign)).toThrow(RangeError);
    expect(() => games.score(foreign)).toThrow(/^game/);
    expect(() => games.score(foreign, true)).toThrow(/^game/);
  });

  it('does not know the games of another instance: the record belongs to the instance', () => {
    const a = new ModeGames();
    const b = new ModeGames();
    const game = a.create(SMALL, 42);
    expect(a.score(game).threeBV).toBeGreaterThan(0);
    expect(() => b.score(game)).toThrow(/^game/);
  });

  it('needs no record for a finished game, whoever built it', () => {
    const games = new ModeGames();
    const foreign = createGame(SMALL, 7);
    playToLoss(foreign, SMALL, 7, 99);
    const score = games.score(foreign);
    expect(score.outcome).toBe('lost');
    expect(score.timeMs).toBe(99);
    expect(score.threeBV).toBe(expectedThreeBV(SMALL, 7));
  });

  it('gives the same score for the same game every time', () => {
    const games = new ModeGames();
    const game = games.create(SMALL, 42);
    expect(games.score(game)).toEqual(games.score(game));
  });
});
