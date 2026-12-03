import { describe, expect, it } from 'vitest';
import { PRESETS, SeededBoardGenerator, TimeAttackMode, createGame } from '../index.js';
import type { Game, PlayerResult } from '../index.js';

// M4-T02. Option A (developer decision of 2026-12-03): one `TimeAttackMode` per difficulty; the registry holds
// the default one (beginner) and the web builds the others.

type Preset = keyof typeof PRESETS;
const PRESET_IDS: readonly Preset[] = ['beginner', 'intermediate', 'expert'];

/** Reveals every safe cell in index order, from the plain generator's board, so the game is won. */
function playToWin(game: Game, preset: Preset, seed: number): void {
  const config = PRESETS[preset];
  const { board } = new SeededBoardGenerator().generate(config, seed);
  let t = 0;
  for (let index = 0; index < config.width * config.height; index += 1) {
    if (board.isMine(index) || game.view().cells[index]?.state === 'revealed') continue;
    t += 7;
    game.apply({ type: 'reveal', index, t });
  }
}

function playToLoss(game: Game, preset: Preset, seed: number, t: number): void {
  const config = PRESETS[preset];
  const { board } = new SeededBoardGenerator().generate(config, seed);
  const mine = [...Array(config.width * config.height).keys()].find((i) => board.isMine(i));
  if (mine === undefined) throw new Error('test setup: the board has no mine');
  game.apply({ type: 'reveal', index: mine, t });
}

const WON: PlayerResult = { outcome: 'won', timeMs: 5000, safeCellsRevealed: 71, threeBV: 20 };
const LOST: PlayerResult = { outcome: 'lost', timeMs: 3000, safeCellsRevealed: 30, threeBV: 20 };
const DNF: PlayerResult = { outcome: 'lost', timeMs: null, safeCellsRevealed: 12, threeBV: 20 };
const FORFEIT: PlayerResult = {
  outcome: 'forfeit',
  timeMs: null,
  safeCellsRevealed: 3,
  threeBV: 20,
};

describe('TimeAttackMode identity', () => {
  it('has the id and name of the solo mode, and is beginner unless told otherwise', () => {
    const mode = new TimeAttackMode();
    expect(mode.id).toBe('time-attack');
    expect(mode.displayName).toBe('Time attack');
    expect(mode.preset).toBe('beginner');
  });

  it.each(PRESET_IDS)('gives the board of the %s preset', (preset) => {
    const mode = new TimeAttackMode(preset);
    expect(mode.id).toBe('time-attack');
    expect(mode.preset).toBe(preset);
    expect(mode.boardConfig()).toEqual(PRESETS[preset]);
  });

  it('rejects a preset it does not know, including names that live on every object', () => {
    for (const bad of ['', 'huge', 'Beginner', '__proto__', 'constructor', 'toString']) {
      expect(() => new TimeAttackMode(bad as Preset)).toThrow(RangeError);
      expect(() => new TimeAttackMode(bad as Preset)).toThrow(/^preset/);
    }
    expect(() => new TimeAttackMode(undefined as unknown as Preset)).not.toThrow();
    expect(() => new TimeAttackMode(null as unknown as Preset)).toThrow(/^preset/);
  });

  it('hands out a board config that a caller cannot change', () => {
    const config = new TimeAttackMode('intermediate').boardConfig();
    expect(Object.isFrozen(config)).toBe(true);
    expect(() => {
      (config as { mineCount: number }).mineCount = 1;
    }).toThrow(TypeError);
    expect(new TimeAttackMode('intermediate').boardConfig().mineCount).toBe(40);
  });
});

describe('TimeAttackMode.createGame', () => {
  it.each(PRESET_IDS)('builds the engine game of the %s preset for the seed', (preset) => {
    const mode = new TimeAttackMode(preset);
    for (const seed of [0, 42, 4294967295]) {
      const game = mode.createGame(seed);
      expect(game.view()).toEqual(createGame(PRESETS[preset], seed).view());
    }
  });

  it('plays the same game for the same seed, and another for another seed', () => {
    const mode = new TimeAttackMode('intermediate');
    expect(mode.createGame(5).view()).toEqual(mode.createGame(5).view());
    expect(mode.createGame(5).view()).not.toEqual(mode.createGame(6).view());
  });

  it('rejects a bad seed with the engine error', () => {
    const mode = new TimeAttackMode();
    expect(() => mode.createGame(-1)).toThrow(/^seed/);
    expect(() => mode.createGame(1.5)).toThrow(RangeError);
    expect(() => mode.createGame(2 ** 32)).toThrow(RangeError);
  });
});

describe('TimeAttackMode.playerResult', () => {
  it.each(PRESET_IDS)('scores a win on the %s preset from its result', (preset) => {
    const mode = new TimeAttackMode(preset);
    const game = mode.createGame(42);
    playToWin(game, preset, 42);
    const result = game.result();
    expect(result?.outcome).toBe('won');
    expect(mode.playerResult(game)).toEqual({
      outcome: 'won',
      timeMs: result?.timeMs,
      safeCellsRevealed: result?.totalSafeCells,
      threeBV: result?.threeBV,
    });
  });

  it('scores a loss with the time of the losing command', () => {
    const mode = new TimeAttackMode();
    const game = mode.createGame(42);
    playToLoss(game, 'beginner', 42, 1500);
    const score = mode.playerResult(game);
    expect(score.outcome).toBe('lost');
    expect(score.timeMs).toBe(1500);
    expect(score.threeBV).toBe(game.result()?.threeBV);
  });

  it('scores a game that is not finished as a did-not-finish with its 3BV and progress', () => {
    const mode = new TimeAttackMode('expert');
    const game = mode.createGame(99);
    const dnf = mode.playerResult(game);
    expect(dnf).toEqual({
      outcome: 'lost',
      timeMs: null,
      safeCellsRevealed: game.view().revealedCount,
      threeBV: dnf.threeBV,
    });
    // The recorded 3BV is the one that the finished game reports.
    playToLoss(game, 'expert', 99, 10);
    expect(game.result()?.threeBV).toBe(dnf.threeBV);
    expect(dnf.threeBV).toBeGreaterThan(0);
  });

  it('scores a forfeit with no time', () => {
    const mode = new TimeAttackMode();
    const game = mode.createGame(1);
    expect(mode.playerResult(game, true)).toEqual({
      outcome: 'forfeit',
      timeMs: null,
      safeCellsRevealed: game.view().revealedCount,
      threeBV: mode.playerResult(game).threeBV,
    });
  });

  it('throws for a running game that another mode instance built', () => {
    const a = new TimeAttackMode();
    const b = new TimeAttackMode();
    const game = a.createGame(3);
    expect(() => b.playerResult(game)).toThrow(RangeError);
    expect(() => b.playerResult(game)).toThrow(/^game/);
    expect(() => new TimeAttackMode().playerResult(createGame(PRESETS.beginner, 3))).toThrow(
      /^game/,
    );
  });
});

describe('TimeAttackMode.decide', () => {
  it('names a finished run the winner of its own solo race', () => {
    expect(new TimeAttackMode().decide([WON])).toEqual({ winnerIndex: 0, reason: 'faster' });
  });

  it('gives no winner for a run that hit a mine or did not finish', () => {
    const mode = new TimeAttackMode();
    expect(mode.decide([LOST])).toEqual({ winnerIndex: null, reason: 'opponent-dnf' });
    expect(mode.decide([DNF])).toEqual({ winnerIndex: null, reason: 'opponent-dnf' });
  });

  it('gives no winner for a forfeit and says so', () => {
    expect(new TimeAttackMode().decide([FORFEIT])).toEqual({
      winnerIndex: null,
      reason: 'forfeit',
    });
  });

  it('wants exactly one result', () => {
    const mode = new TimeAttackMode();
    expect(() => mode.decide([])).toThrow(RangeError);
    expect(() => mode.decide([])).toThrow(/^results.*exactly one/);
    expect(() => mode.decide([WON, WON])).toThrow(/^results.*exactly one.*got 2/);
  });

  it('rejects an outcome it does not know', () => {
    const odd = { ...WON, outcome: 'draw' } as unknown as PlayerResult;
    expect(() => new TimeAttackMode().decide([odd])).toThrow(/^results\[0\]\.outcome/);
  });

  it('is a pure function of the result: same input, same answer, input untouched', () => {
    const mode = new TimeAttackMode('expert');
    const input = [WON] as const;
    const copy: unknown = JSON.parse(JSON.stringify(input));
    expect(mode.decide(input)).toEqual(mode.decide(input));
    expect(input).toEqual(copy);
    // The preset does not change the rule.
    expect(new TimeAttackMode('beginner').decide(input)).toEqual(mode.decide(input));
  });
});
