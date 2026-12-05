import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  GhostPlayer,
  InvalidReplayError,
  PRESETS,
  SeededBoardGenerator,
  createGame,
  createPrng,
  replay,
} from '../index.js';
import type { BoardConfig, Command, GameView, ReplayLog } from '../index.js';

// M4-T04. A ghost is a recorded run played back as a stand-in opponent. Everything it shows must equal what
// the live game showed at that time, so the reference for each check is a plain `Game` driven by hand.

const SMALL: BoardConfig = { width: 6, height: 6, mineCount: 6 };

/** The log of a game that `play` drives. */
function logOf(
  config: BoardConfig,
  seed: number,
  play: (game: ReturnType<typeof createGame>) => void,
): ReplayLog {
  const game = createGame(config, seed);
  play(game);
  return { version: 1, config, seed, commands: game.log() };
}

/** A perfect player: reveals every safe cell that is still hidden, in index order, 100 ms apart. */
function winningLog(config: BoardConfig, seed: number): ReplayLog {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  return logOf(config, seed, (game) => {
    let t = 0;
    for (let index = 0; index < config.width * config.height; index += 1) {
      const cell = game.view().cells[index];
      if (board.isMine(index) || cell?.state !== 'hidden') continue;
      t += 100;
      game.apply({ type: 'reveal', index, t });
    }
  });
}

/** A player who opens one safe cell at t = 150 and then steps on the lowest mine at t = `lossT`. */
function losingLog(config: BoardConfig, seed: number, lossT: number): ReplayLog {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  return logOf(config, seed, (game) => {
    const total = config.width * config.height;
    let mine = 0;
    while (!board.isMine(mine)) mine += 1;
    let safe = 0;
    while (board.isMine(safe) || game.view().cells[safe]?.state !== 'hidden') {
      safe += 1;
      if (safe >= total) throw new Error('no hidden safe cell');
    }
    game.apply({ type: 'reveal', index: safe, t: 150 });
    game.apply({ type: 'reveal', index: mine, t: lossT });
  });
}

/** A noisy player: reveals, flags and chords on random cells, with random gaps. Ends when over or at `max`. */
function randomLog(config: BoardConfig, seed: number, playSeed: number, max = 300): ReplayLog {
  return logOf(config, seed, (game) => {
    const rng = createPrng(playSeed);
    const total = config.width * config.height;
    let t = 0;
    for (let n = 0; n < max; n += 1) {
      const { status } = game.view();
      if (status === 'won' || status === 'lost') break;
      t += rng.nextInt(400);
      const roll = rng.nextInt(10);
      const type = roll < 6 ? 'reveal' : roll < 8 ? 'flag' : 'chord';
      game.apply({ type, index: rng.nextInt(total), t });
    }
  });
}

/** What the live game showed at `tMs`: a fresh game with every command up to that time applied. */
function viewAt(log: ReplayLog, tMs: number): GameView {
  const game = createGame(log.config, log.seed);
  for (const command of log.commands) {
    if (command.t <= tMs) game.apply(command);
  }
  return game.view();
}

describe('GhostPlayer: starting', () => {
  it('shows the opening and nothing else until it is advanced', () => {
    const log = winningLog(PRESETS.beginner, 42);
    const ghost = new GhostPlayer(log);
    expect(ghost.progress()).toBe(createGame(log.config, log.seed).view().revealedCount);
    expect(ghost.result()).toBeUndefined();
  });

  it('is idle for an empty log: nothing happens however far it is advanced', () => {
    const log: ReplayLog = { version: 1, config: PRESETS.beginner, seed: 7, commands: [] };
    const ghost = new GhostPlayer(log);
    const reference = createGame(log.config, log.seed).view();
    expect(ghost.advanceTo(0)).toEqual(reference);
    expect(ghost.advanceTo(3_600_000)).toEqual(reference);
    expect(ghost.advanceTo(Infinity)).toEqual(reference);
    expect(ghost.result()).toBeUndefined();
  });

  it('is already won, at time 0, on a board that the opening clears', () => {
    const log: ReplayLog = {
      version: 1,
      config: { width: 3, height: 3, mineCount: 0 },
      seed: 1,
      commands: [],
    };
    const ghost = new GhostPlayer(log);
    expect(ghost.advanceTo(0).status).toBe('won');
    expect(ghost.result()).toMatchObject({ outcome: 'won', timeMs: 0 });
  });

  it('needs no clock, and two ghosts of one log do not share state', () => {
    const log = winningLog(SMALL, 5);
    const a = new GhostPlayer(log);
    const b = new GhostPlayer(log);
    a.advanceTo(Infinity);
    expect(a.result()?.outcome).toBe('won');
    expect(b.result()).toBeUndefined();
    expect(b.progress()).toBeLessThan(a.progress());
  });
});

describe('GhostPlayer.advanceTo', () => {
  it('applies the commands with t <= tMs: the boundary is inclusive', () => {
    const log = winningLog(PRESETS.beginner, 42);
    const first = log.commands[0] as Command;
    const ghost = new GhostPlayer(log);
    const before = ghost.advanceTo(first.t - 1);
    expect(before.status).toBe('ready');
    const at = ghost.advanceTo(first.t);
    expect(at.status).toBe('playing');
    expect(at).toEqual(viewAt(log, first.t));
  });

  it('reaches the same final view as replay, in one big step or in Infinity', () => {
    const log = winningLog(PRESETS.intermediate, 2024);
    const last = (log.commands.at(-1) as Command).t;
    const expected = replay(log).view();
    expect(new GhostPlayer(log).advanceTo(last)).toEqual(expected);
    expect(new GhostPlayer(log).advanceTo(Infinity)).toEqual(expected);
    expect(new GhostPlayer(log).advanceTo(last * 1000)).toEqual(expected);
  });

  it('gives the same view in small steps as in one step, and as the live game at every step', () => {
    const log = winningLog(PRESETS.beginner, 99);
    const last = (log.commands.at(-1) as Command).t;
    const stepped = new GhostPlayer(log);
    for (let t = 0; t <= last + 50; t += 7) {
      expect(stepped.advanceTo(t)).toEqual(viewAt(log, t));
    }
    expect(stepped.advanceTo(last + 50)).toEqual(new GhostPlayer(log).advanceTo(last + 50));
  });

  it('never moves backward: an earlier time returns the current view unchanged', () => {
    const log = winningLog(PRESETS.beginner, 42);
    const mid = (log.commands[Math.floor(log.commands.length / 2)] as Command).t;
    const ghost = new GhostPlayer(log);
    const now = ghost.advanceTo(mid);
    const progress = ghost.progress();
    expect(ghost.advanceTo(0)).toEqual(now);
    expect(ghost.advanceTo(mid - 1)).toEqual(now);
    expect(ghost.advanceTo(-5)).toEqual(now);
    expect(ghost.advanceTo(-Infinity)).toEqual(now);
    expect(ghost.progress()).toBe(progress);
  });

  it('hands out the same frozen view object while nothing changes', () => {
    const log = winningLog(SMALL, 3);
    const ghost = new GhostPlayer(log);
    const first = ghost.advanceTo(log.commands[0]?.t ?? 0);
    expect(ghost.advanceTo(0)).toBe(first);
    expect(ghost.advanceTo(1)).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
  });

  it('refuses a time that is not a number, and leaves the ghost as it was', () => {
    const log = winningLog(SMALL, 3);
    const ghost = new GhostPlayer(log);
    const before = ghost.advanceTo(log.commands[0]?.t ?? 0);
    expect(() => ghost.advanceTo(Number.NaN)).toThrow(RangeError);
    expect(() => ghost.advanceTo(Number.NaN)).toThrow(/^tMs/);
    expect(() => ghost.advanceTo('5' as unknown as number)).toThrow(/^tMs/);
    expect(ghost.advanceTo(0)).toBe(before);
  });

  it('shows no mine until the ghost game is over (the engine view rule still holds)', () => {
    const log = losingLog(PRESETS.beginner, 42, 900);
    const ghost = new GhostPlayer(log);
    expect('exposedMines' in ghost.advanceTo(899)).toBe(false);
    expect('exposedMines' in ghost.advanceTo(900)).toBe(true);
  });
});

describe('GhostPlayer: the end of the ghost game', () => {
  it('a ghost of a win ends won, with the result of the logged game', () => {
    const log = winningLog(PRESETS.beginner, 42);
    const last = (log.commands.at(-1) as Command).t;
    const ghost = new GhostPlayer(log);
    expect(ghost.result()).toBeUndefined();
    ghost.advanceTo(last - 1);
    expect(ghost.result()).toBeUndefined();
    ghost.advanceTo(last);
    expect(ghost.result()).toEqual(replay(log).result());
    expect(ghost.result()).toMatchObject({ outcome: 'won', timeMs: last });
  });

  it('a ghost of a loss ends lost at the logged time, and progress keeps what it had opened', () => {
    const log = losingLog(PRESETS.beginner, 42, 1234);
    const ghost = new GhostPlayer(log);
    expect(ghost.advanceTo(1233).status).toBe('playing');
    expect(ghost.result()).toBeUndefined();
    const progressBefore = ghost.progress();
    expect(ghost.advanceTo(1234).status).toBe('lost');
    expect(ghost.result()).toMatchObject({ outcome: 'lost', timeMs: 1234 });
    expect(ghost.progress()).toBe(progressBefore);
    expect(ghost.advanceTo(10_000_000).status).toBe('lost');
    expect(ghost.result()?.timeMs).toBe(1234);
  });

  it('progress is the number of safe cells revealed, opening included, and never goes down', () => {
    const log = randomLog(PRESETS.intermediate, 31337, 5, 400);
    const ghost = new GhostPlayer(log);
    let last = ghost.progress();
    for (let t = 0; t <= (log.commands.at(-1)?.t ?? 0) + 100; t += 13) {
      const view = ghost.advanceTo(t);
      expect(ghost.progress()).toBe(view.revealedCount);
      expect(ghost.progress()).toBeGreaterThanOrEqual(last);
      last = ghost.progress();
    }
  });
});

describe('GhostPlayer: input that is not a good log', () => {
  const good = (): ReplayLog => winningLog(SMALL, 5);

  it('throws InvalidReplayError for a malformed log', () => {
    expect(() => new GhostPlayer({ ...good(), version: 2 } as unknown as ReplayLog)).toThrow(
      InvalidReplayError,
    );
    expect(() => new GhostPlayer(null as unknown as ReplayLog)).toThrow(InvalidReplayError);
    const commands = [
      { type: 'reveal', index: 0, t: 500 },
      { type: 'reveal', index: 1, t: 400 },
    ] as const;
    expect(() => new GhostPlayer({ ...good(), commands })).toThrow(/commands\[1\]\.t/);
  });

  it('throws at construction, not later, for a command that the game would not accept', () => {
    const log = good();
    const first = log.commands[0] as Command;
    const twice: ReplayLog = { ...log, commands: [first, { ...first, t: first.t + 1 }] };
    expect(() => new GhostPlayer(twice)).toThrow(InvalidReplayError);
    expect(() => new GhostPlayer(twice)).toThrow(/commands\[1\]/);
  });

  it('throws for a config that leaves no room for a safe opening', () => {
    const crowded: ReplayLog = {
      version: 1,
      config: { width: 2, height: 2, mineCount: 3 },
      seed: 1,
      commands: [],
    };
    expect(() => new GhostPlayer(crowded)).toThrow(InvalidReplayError);
  });

  it("keeps its own copy: changing the caller's log afterwards changes nothing", () => {
    const log = winningLog(SMALL, 5);
    const commands = [...log.commands];
    const ghost = new GhostPlayer({ ...log, commands });
    commands.length = 0;
    expect(ghost.advanceTo(Infinity)).toEqual(replay(log).view());
  });
});

describe("GhostPlayer: the caller's objects", () => {
  it('does not follow a command object that the caller changes after the ghost was made', () => {
    const log = winningLog(SMALL, 5);
    const commands = log.commands.map((command) => ({ ...command }));
    const ghost = new GhostPlayer({ ...log, commands });
    for (const command of commands) command.index = 0;
    expect(ghost.advanceTo(Infinity)).toEqual(replay(log).view());
  });
});

describe('GhostPlayer: properties', () => {
  const configs: readonly BoardConfig[] = [
    SMALL,
    PRESETS.beginner,
    { width: 12, height: 5, mineCount: 12 },
  ];

  it('any non-decreasing schedule of times shows what the live game showed, for random noisy games', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...configs),
        fc.integer({ min: 0, max: 4294967295 }),
        fc.integer({ min: 0, max: 4294967295 }),
        fc.array(fc.integer({ min: 0, max: 600 }), { minLength: 1, maxLength: 25 }),
        (config, seed, playSeed, gaps) => {
          const log = randomLog(config, seed, playSeed);
          const ghost = new GhostPlayer(log);
          let t = 0;
          for (const gap of gaps) {
            t += gap;
            expect(ghost.advanceTo(t)).toEqual(viewAt(log, t));
          }
          // Going back never changes anything.
          const now = ghost.advanceTo(t);
          expect(ghost.advanceTo(Math.floor(t / 2))).toBe(now);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('the end of the log gives the replay: same view, same result (also for lost and unfinished games)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...configs),
        fc.integer({ min: 0, max: 4294967295 }),
        fc.integer({ min: 0, max: 4294967295 }),
        (config, seed, playSeed) => {
          const log = randomLog(config, seed, playSeed);
          const ghost = new GhostPlayer(log);
          const expected = replay(log);
          expect(ghost.advanceTo(Infinity)).toEqual(expected.view());
          expect(ghost.result()).toEqual(expected.result());
        },
      ),
      { numRuns: 300 },
    );
  });
});
