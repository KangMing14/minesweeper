import { describe, expect, it } from 'vitest';
import { PRESETS, RaceMode, SeededBoardGenerator, TimeAttackMode, createGame } from '../index.js';
import type { Game, MatchOutcome, PlayerResult } from '../index.js';

// M4-T03. The rules under test are ADR-010 (D-01, D-02): a mine hit is a DNF, a win beats a DNF, both won:
// the lower time, both DNF: more safe cells, a forfeit loses to anything that did not forfeit.

type Preset = keyof typeof PRESETS;
const PRESET_IDS: readonly Preset[] = ['beginner', 'intermediate', 'expert'];

const won = (timeMs: number, safe = 71): PlayerResult => ({
  outcome: 'won',
  timeMs,
  safeCellsRevealed: safe,
  threeBV: 20,
});
const lost = (safe: number, timeMs: number | null = 3000): PlayerResult => ({
  outcome: 'lost',
  timeMs,
  safeCellsRevealed: safe,
  threeBV: 20,
});
const dnf = (safe: number): PlayerResult => lost(safe, null);
const forfeit = (safe = 3): PlayerResult => ({
  outcome: 'forfeit',
  timeMs: null,
  safeCellsRevealed: safe,
  threeBV: 20,
});

function revealAllSafe(game: Game, preset: Preset, seed: number, step: number): void {
  const config = PRESETS[preset];
  const { board } = new SeededBoardGenerator().generate(config, seed);
  let t = 0;
  for (let index = 0; index < config.width * config.height; index += 1) {
    if (board.isMine(index) || game.view().cells[index]?.state === 'revealed') continue;
    t += step;
    game.apply({ type: 'reveal', index, t });
  }
}

describe('RaceMode identity', () => {
  it('has the race id and name, and is the intermediate (ranked) board unless told otherwise', () => {
    const mode = new RaceMode();
    expect(mode.id).toBe('race');
    expect(mode.displayName).toBe('Race');
    expect(mode.preset).toBe('intermediate');
    expect(mode.boardConfig()).toEqual(PRESETS.intermediate);
  });

  it.each(PRESET_IDS)('gives the board of the %s preset', (preset) => {
    const mode = new RaceMode(preset);
    expect(mode.id).toBe('race');
    expect(mode.preset).toBe(preset);
    expect(mode.boardConfig()).toEqual(PRESETS[preset]);
    expect(Object.isFrozen(mode.boardConfig())).toBe(true);
  });

  it('rejects a preset it does not know, including names that live on every object', () => {
    for (const bad of ['', 'huge', 'Beginner', '__proto__', 'constructor', 'toString']) {
      expect(() => new RaceMode(bad as Preset)).toThrow(RangeError);
      expect(() => new RaceMode(bad as Preset)).toThrow(/^preset/);
    }
    expect(() => new RaceMode(null as unknown as Preset)).toThrow(/^preset/);
  });
});

describe('RaceMode.createGame and playerResult', () => {
  it.each(PRESET_IDS)('gives both players the same %s board for one seed', (preset) => {
    const mode = new RaceMode(preset);
    for (const seed of [0, 42, 4294967295]) {
      const a = mode.createGame(seed);
      const b = mode.createGame(seed);
      expect(a).not.toBe(b);
      expect(a.view()).toEqual(b.view());
      expect(a.view()).toEqual(createGame(PRESETS[preset], seed).view());
    }
  });

  it('rejects a bad seed', () => {
    expect(() => new RaceMode().createGame(-1)).toThrow(/^seed/);
  });

  it('scores a win with its time and the 3BV, and a running game as a did-not-finish', () => {
    const mode = new RaceMode('beginner');
    const game = mode.createGame(9);
    const running = mode.playerResult(game);
    expect(running).toMatchObject({ outcome: 'lost', timeMs: null });
    expect(running.threeBV).toBeGreaterThan(0);
    revealAllSafe(game, 'beginner', 9, 7);
    const finished = mode.playerResult(game);
    expect(finished.outcome).toBe('won');
    expect(finished.timeMs).toBe(game.result()?.timeMs);
    expect(finished.threeBV).toBe(running.threeBV);
  });

  it('scores a forfeit with no time, and refuses a running game of another instance', () => {
    const mode = new RaceMode('beginner');
    expect(mode.playerResult(mode.createGame(3), true)).toMatchObject({
      outcome: 'forfeit',
      timeMs: null,
    });
    const foreign = new RaceMode('beginner').createGame(3);
    expect(() => mode.playerResult(foreign)).toThrow(/^game/);
  });
});

describe('RaceMode.decide', () => {
  const mode = new RaceMode();
  const cases: readonly [string, PlayerResult, PlayerResult, MatchOutcome][] = [
    ['a win beats a mine hit', won(9000), lost(40), { winnerIndex: 0, reason: 'opponent-dnf' }],
    ['a win beats a did-not-finish', won(9000), dnf(5), { winnerIndex: 0, reason: 'opponent-dnf' }],
    [
      'a win beats a mine hit that got further',
      won(9000, 71),
      lost(70),
      { winnerIndex: 0, reason: 'opponent-dnf' },
    ],
    ['both won, the first is faster', won(8000), won(9000), { winnerIndex: 0, reason: 'faster' }],
    ['both won, the second is faster', won(9000), won(8000), { winnerIndex: 1, reason: 'faster' }],
    ['both won at the same time', won(8000), won(8000), { winnerIndex: null, reason: 'tie' }],
    [
      'both won at time 0 (a board the opening clears)',
      won(0),
      won(0),
      { winnerIndex: null, reason: 'tie' },
    ],
    ['both won, 1 ms apart', won(8001), won(8000), { winnerIndex: 1, reason: 'faster' }],
    [
      'both lost, the first got further',
      lost(40),
      lost(30),
      { winnerIndex: 0, reason: 'progress' },
    ],
    [
      'both lost, the second got further',
      lost(30),
      lost(40),
      { winnerIndex: 1, reason: 'progress' },
    ],
    [
      'both lost, the later mine hit does not matter',
      lost(30, 9000),
      lost(30, 1000),
      { winnerIndex: null, reason: 'tie' },
    ],
    [
      'a mine hit and a did-not-finish compare progress',
      lost(40, 2000),
      dnf(30),
      { winnerIndex: 0, reason: 'progress' },
    ],
    [
      'both did not finish with equal progress',
      dnf(30),
      dnf(30),
      { winnerIndex: null, reason: 'tie' },
    ],
    ['a forfeit loses to a win', forfeit(), won(9000), { winnerIndex: 1, reason: 'forfeit' }],
    [
      'a forfeit loses to a mine hit, whatever the progress',
      lost(1),
      forfeit(60),
      { winnerIndex: 0, reason: 'forfeit' },
    ],
    [
      'a forfeit loses to a did-not-finish',
      forfeit(60),
      dnf(1),
      { winnerIndex: 1, reason: 'forfeit' },
    ],
    ['both forfeit', forfeit(10), forfeit(20), { winnerIndex: null, reason: 'tie' }],
  ];

  it.each(cases)('%s', (_name, a, b, expected) => {
    expect(mode.decide([a, b])).toEqual(expected);
  });

  it.each(cases)('swapping the players swaps the winner: %s', (_name, a, b, expected) => {
    const swapped = mode.decide([b, a]);
    const flipped = expected.winnerIndex === null ? null : expected.winnerIndex === 0 ? 1 : 0;
    expect(swapped).toEqual({ winnerIndex: flipped, reason: expected.reason });
  });

  it('is deterministic and leaves its input alone', () => {
    const input = Object.freeze([Object.freeze(won(8000)), Object.freeze(lost(40))]);
    const first = mode.decide(input);
    for (let i = 0; i < 5; i += 1) expect(mode.decide(input)).toEqual(first);
    expect(new RaceMode('expert').decide(input)).toEqual(first);
  });

  it('refuses any number of results but two', () => {
    for (const results of [[], [won(1)], [won(1), won(2), won(3)]]) {
      expect(() => mode.decide(results)).toThrow(RangeError);
      expect(() => mode.decide(results)).toThrow(/^results/);
    }
  });

  it('refuses an outcome it does not know', () => {
    const bad = { ...won(1), outcome: 'draw' } as unknown as PlayerResult;
    expect(() => mode.decide([bad, won(2)])).toThrow(/^results\[0\]\.outcome/);
    expect(() => mode.decide([won(2), bad])).toThrow(/^results\[1\]\.outcome/);
  });

  it('refuses a win without a usable time', () => {
    for (const timeMs of [null, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const bad = { ...won(1), timeMs } as PlayerResult;
      expect(() => mode.decide([bad, won(2)])).toThrow(/^results\[0\]\.timeMs/);
      expect(() => mode.decide([won(2), bad])).toThrow(/^results\[1\]\.timeMs/);
    }
  });

  it('refuses a progress count that is not a whole number from 0', () => {
    for (const safeCellsRevealed of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const bad = { ...dnf(1), safeCellsRevealed } as PlayerResult;
      expect(() => mode.decide([bad, dnf(2)])).toThrow(/^results\[0\]\.safeCellsRevealed/);
      expect(() => mode.decide([dnf(2), bad])).toThrow(/^results\[1\]\.safeCellsRevealed/);
    }
  });
});

describe('a race played through the mode', () => {
  it('names the faster of two players on one board, and a loser who hit a mine', () => {
    const mode = new RaceMode('beginner');
    const fast = mode.createGame(21);
    const slow = mode.createGame(21);
    const crashed = mode.createGame(21);
    revealAllSafe(fast, 'beginner', 21, 5);
    revealAllSafe(slow, 'beginner', 21, 9);
    const { board } = new SeededBoardGenerator().generate(PRESETS.beginner, 21);
    const mine = [...Array(81).keys()].find((i) => board.isMine(i)) ?? -1;
    crashed.apply({ type: 'reveal', index: mine, t: 100 });

    const [f, s, c] = [fast, slow, crashed].map((g) => mode.playerResult(g)) as [
      PlayerResult,
      PlayerResult,
      PlayerResult,
    ];
    expect(mode.decide([s, f])).toEqual({ winnerIndex: 1, reason: 'faster' });
    expect(mode.decide([c, s])).toEqual({ winnerIndex: 1, reason: 'opponent-dnf' });
  });

  it('is a different mode from time attack on the same board', () => {
    expect(new RaceMode('beginner').id).not.toBe(new TimeAttackMode('beginner').id);
  });
});
