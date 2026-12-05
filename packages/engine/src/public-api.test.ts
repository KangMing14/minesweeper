import { describe, expect, it } from 'vitest';
import {
  Board,
  Game,
  GhostPlayer,
  InvalidBoardConfigError,
  InvalidReplayError,
  ModeRegistry,
  PRESETS,
  SafeOpeningPolicy,
  SeededBoardGenerator,
  RaceMode,
  TimeAttackMode,
  cellCount,
  createGame,
  createPrng,
  defaultModes,
  replay,
  safeCellCount,
  validateBoardConfig,
  validateReplayLog,
} from './index.js';
import type {
  BoardGenerator,
  Clock,
  Command,
  GameEvent,
  GameMode,
  GameResult,
  GameView,
  GeneratedBoard,
  MatchOutcome,
  ModeId,
  PlayerResult,
  Prng,
  ReplayLog,
} from './index.js';

// M1-T07: a consumer's view of the engine. Everything this file touches comes from `./index.js` and nothing
// else, exactly as `apps/web`, `apps/server` and `protocol` will import it, so a name that is needed to play
// a game but missing from the public entry point fails here.
//
// The board, 3 x 3, indices counted row by row from the top-left, mines `M` at 0 and 8:
//
//     M 1 0        index 0 1 2        number of adjacent mines per safe cell:
//     1 2 1              3 4 5        1 -> 1, 2 -> 0, 3 -> 1, 4 -> 2, 5 -> 1, 6 -> 0, 7 -> 1
//     0 1 M              6 7 8
const THREE_BY_THREE = { width: 3, height: 3, mineCount: 2 } as const;
const THREE_BY_THREE_CONFIG = THREE_BY_THREE;

/** Applies a command and checks that subscribers heard exactly the events that `apply` returned. */
function play(game: Game, heard: GameEvent[], command: Command): readonly GameEvent[] {
  const before = heard.length;
  const returned = game.apply(command);
  expect(heard.slice(before)).toEqual(returned);
  return returned;
}

describe('playing a game through the public entry point only', () => {
  it('wins a game with a reveal, a flag, a chord and a cascade', () => {
    const game = new Game(new Board(THREE_BY_THREE, [0, 8]));
    const heard: GameEvent[] = [];
    game.subscribe((event) => heard.push(event));

    const fresh: GameView = game.view();
    expect(fresh.status).toBe('ready');
    expect(fresh.revealedCount).toBe(0);
    expect(fresh.minesRemaining).toBe(2);
    expect(fresh.cells.every((cell) => cell.state === 'hidden')).toBe(true);
    expect('exposedMines' in fresh).toBe(false);

    // Revealing the empty cell 2 opens its neighbors 1, 4 and 5, which show numbers and stop the spread.
    const opening = play(game, heard, { type: 'reveal', index: 2, t: 1000 });
    expect(opening).toHaveLength(1);
    const [opened] = opening;
    expect(opened?.type).toBe('cellsRevealed');
    if (opened?.type !== 'cellsRevealed') throw new Error('expected a cellsRevealed event');
    expect([...opened.cells].sort((a, b) => a.index - b.index)).toEqual([
      { index: 1, value: 1 },
      { index: 2, value: 0 },
      { index: 4, value: 2 },
      { index: 5, value: 1 },
    ]);
    expect(game.view().status).toBe('playing');
    expect('exposedMines' in game.view()).toBe(false);

    // A flag on the mine at 0: flags are optional, but a chord needs them.
    expect(play(game, heard, { type: 'flag', index: 0, t: 2000 })).toEqual([
      { type: 'flagToggled', index: 0, flagged: true },
    ]);
    expect(game.view().flagCount).toBe(1);
    expect(game.view().minesRemaining).toBe(1);

    // Cell 1 shows 1 and has one flagged neighbor, so a chord opens its only other hidden neighbor, 3.
    expect(play(game, heard, { type: 'chord', index: 1, t: 3000 })).toEqual([
      { type: 'cellsRevealed', cells: [{ index: 3, value: 1 }] },
    ]);

    // The last empty cell, 6, opens 7. That is every safe cell, so the game is won.
    const finish = play(game, heard, { type: 'reveal', index: 6, t: 4000 });
    expect(finish.map((event) => event.type)).toEqual(['cellsRevealed', 'gameWon']);
    expect(finish[1]).toEqual({ type: 'gameWon', t: 4000 });

    const won = game.view();
    expect(won.status).toBe('won');
    expect(won.revealedCount).toBe(safeCellCount(THREE_BY_THREE));
    expect(won.exposedMines).toEqual([0, 8]);

    // A finished game ignores every command and leaves the view as it was.
    expect(play(game, heard, { type: 'reveal', index: 0, t: 5000 })).toEqual([]);
    expect(game.view()).toEqual(won);
    expect(heard.map((event) => event.type)).toEqual([
      'cellsRevealed',
      'flagToggled',
      'cellsRevealed',
      'cellsRevealed',
      'gameWon',
    ]);
  });

  it('loses on a mine, which stays hidden in the cells and is exposed in the view', () => {
    const game = new Game(new Board({ width: 3, height: 3, mineCount: 1 }, [4]));
    const heard: GameEvent[] = [];
    game.subscribe((event) => heard.push(event));

    play(game, heard, { type: 'reveal', index: 0, t: 100 });
    expect(play(game, heard, { type: 'reveal', index: 4, t: 500 })).toEqual([
      { type: 'gameLost', t: 500, mineIndex: 4 },
    ]);

    const lost = game.view();
    expect(lost.status).toBe('lost');
    expect(lost.exposedMines).toEqual([4]);
    expect(lost.cells[4]).toEqual({ state: 'hidden' });
    expect(lost.revealedCount).toBe(1);
    expect(play(game, heard, { type: 'flag', index: 1, t: 600 })).toEqual([]);
  });

  it('stops delivering events after unsubscribe', () => {
    const game = new Game(new Board(THREE_BY_THREE, [0, 8]));
    const heard: GameEvent[] = [];
    const unsubscribe = game.subscribe((event) => heard.push(event));

    game.apply({ type: 'flag', index: 0, t: 1 });
    unsubscribe();
    game.apply({ type: 'flag', index: 0, t: 2 });

    expect(heard).toEqual([{ type: 'flagToggled', index: 0, flagged: true }]);
  });

  it('throws RangeError for an index outside the board', () => {
    const game = new Game(new Board(THREE_BY_THREE, [0, 8]));
    expect(() => game.apply({ type: 'reveal', index: 9, t: 1 })).toThrow(RangeError);
  });
});

describe('configuration through the public entry point only', () => {
  it('accepts the three presets and counts their cells', () => {
    for (const config of Object.values(PRESETS)) validateBoardConfig(config);
    expect(cellCount(PRESETS.expert)).toBe(480);
    expect(safeCellCount(PRESETS.expert)).toBe(381);
  });

  it('rejects an invalid config with an error that names the field', () => {
    expect(() => validateBoardConfig({ width: 0, height: 9, mineCount: 1 })).toThrow(
      InvalidBoardConfigError,
    );
    try {
      validateBoardConfig({ width: 9, height: 9, mineCount: 81 });
      expect.unreachable('mineCount equal to the cell count must be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidBoardConfigError);
      expect((error as InvalidBoardConfigError).reason.startsWith('mineCount')).toBe(true);
    }
  });
});

describe('seeded randomness through the public entry point only (M2-T01)', () => {
  it('gives a reproducible sequence for a seed and refuses a seed that is not a uint32', () => {
    const a: Prng = createPrng(42);
    const b: Prng = createPrng(42);
    // Seed 42, first two draws: the committed golden vectors (fixtures/prng-vectors.json).
    expect([a.nextUint32(), a.nextUint32()]).toEqual([3825871779, 1851418855]);
    expect([b.nextInt(1000), b.nextInt(1000)]).toEqual([779, 855]);
    expect(() => createPrng(-1)).toThrow(RangeError);
  });
});

// M2-T02: a consumer generates a seeded board and opens it, using only the public entry point.
describe('public API: seeded boards', () => {
  it('generates the same board for a seed and opens it with a cascade', () => {
    const generator: BoardGenerator = new SeededBoardGenerator(new SafeOpeningPolicy());
    const generated: GeneratedBoard = generator.generate(PRESETS.beginner, 42);
    const again = generator.generate(PRESETS.beginner, 42);
    expect(again.opening).toEqual(generated.opening);

    const [cell] = generated.opening;
    expect(cell).toBeDefined();
    const game = new Game(generated.board);
    const events = game.apply({ type: 'reveal', index: cell as number, t: 0 });
    expect(events[0]?.type).toBe('cellsRevealed');
    expect(game.view().revealedCount).toBeGreaterThan(1);
    expect(game.view().status).toBe('playing');
  });

  it('rejects a config with no room for the opening', () => {
    expect(() =>
      new SeededBoardGenerator().generate({ width: 9, height: 9, mineCount: 78 }, 1),
    ).toThrow(InvalidBoardConfigError);
  });
});

describe('starting a game with createGame, through the public entry point only (M2-T03)', () => {
  it('gives a ready game with the opening open, logs only what the player does, and ends in a win or loss', () => {
    const game = createGame(PRESETS.beginner, 42);
    const start: GameView = game.view();
    expect(start.status).toBe('ready');
    expect(start.revealedCount).toBeGreaterThan(0);
    expect(game.log()).toEqual([]);

    const hidden = start.cells.findIndex((cell) => cell.state === 'hidden');
    game.apply({ type: 'flag', index: hidden, t: 250 });
    game.apply({ type: 'flag', index: hidden, t: 100 }); // earlier than 250: rejected
    expect(game.view().status).toBe('playing');
    expect(game.log()).toEqual([{ type: 'flag', index: hidden, t: 250 }]);
  });

  it('accepts a generator of your own and passes the seed on', () => {
    const own: BoardGenerator = {
      generate: (config, seed) => new SeededBoardGenerator().generate(config, seed + 1),
    };
    expect(createGame(PRESETS.beginner, 1, own).view()).toEqual(
      createGame(PRESETS.beginner, 2).view(),
    );
  });
});

describe('replaying a game with replay, through the public entry point only (M2-T04)', () => {
  it('plays a log made from a live game to the same view and the same log', () => {
    const live = createGame(PRESETS.beginner, 42);
    const hidden = live.view().cells.findIndex((cell) => cell.state === 'hidden');
    live.apply({ type: 'flag', index: hidden, t: 300 });
    live.apply({ type: 'flag', index: hidden, t: 450 }); // takes the flag off again
    const log: ReplayLog = { version: 1, config: PRESETS.beginner, seed: 42, commands: live.log() };

    expect(() => validateReplayLog(log)).not.toThrow();
    const again = replay(log);
    expect(again.view()).toEqual(live.view());
    expect(again.log()).toEqual(live.log());
  });

  it('survives JSON, and rejects a bad log with an InvalidReplayError that says where', () => {
    const live = createGame(PRESETS.beginner, 7);
    live.apply({ type: 'flag', index: 0, t: 10 });
    const stored = JSON.parse(
      JSON.stringify({ version: 1, config: PRESETS.beginner, seed: 7, commands: live.log() }),
    ) as ReplayLog;
    expect(replay(stored).view()).toEqual(live.view());

    const bad = {
      ...stored,
      commands: [...stored.commands, { type: 'flag', index: 1, t: 5 }],
    } as ReplayLog;
    try {
      replay(bad);
      expect.unreachable('a t that goes down must be rejected');
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidReplayError);
      expect((error as InvalidReplayError).reason).toMatch(/^commands\[1\]\.t /);
    }
  });
});

describe('reading the result of a game with Game.result, through the public entry point only (M2-T05)', () => {
  it('is undefined until the game ends, then a record of the finished game', () => {
    const game = new Game(new Board({ width: 3, height: 3, mineCount: 1 }, [4]));
    expect(game.result()).toBeUndefined();

    game.apply({ type: 'reveal', index: 0, t: 400 });
    expect(game.result()).toBeUndefined();

    game.apply({ type: 'reveal', index: 4, t: 900 }); // the mine
    const result: GameResult | undefined = game.result();
    expect(result).toEqual({
      outcome: 'lost',
      timeMs: 900,
      safeCellsRevealed: 1,
      totalSafeCells: 8,
      effectiveCommands: 2,
      threeBV: 8,
      threeBVPerSecond: 8000 / 900,
    });
  });

  it('is the same for a game that is replayed from its log', () => {
    const live = createGame({ width: 1, height: 1, mineCount: 0 }, 5); // the opening clears it at t = 0
    const log: ReplayLog = {
      version: 1,
      config: { width: 1, height: 1, mineCount: 0 },
      seed: 5,
      commands: live.log(),
    };
    expect(live.result()).toMatchObject({ outcome: 'won', timeMs: 0, threeBVPerSecond: 0 });
    expect(replay(log).result()).toEqual(live.result());
  });
});

// M3-T02: `Clock` is the engine's one declaration about time. It is an interface only: the engine never reads
// a clock (ADR-002), the caller does, and passes the result in as `t`.
describe('public API: Clock', () => {
  it('lets a caller measure time itself and hand it to the engine as t', () => {
    let now = 1_000;
    const clock: Clock = { nowMs: () => now };
    const start = clock.nowMs();
    const game = createGame({ width: 3, height: 3, mineCount: 2 }, 7);

    now = 1_250;
    game.apply({ type: 'flag', index: 0, t: clock.nowMs() - start });

    expect(game.log()).toEqual([{ type: 'flag', index: 0, t: 250 }]);
  });
});

// M4-T01: a consumer registers its own mode and finds it again, using the names the entry point exports.
describe('game modes through the public entry point only', () => {
  it('registers a mode, finds it by id and plays a game with it', () => {
    const id: ModeId = 'time-attack';
    const mode: GameMode = {
      id,
      displayName: 'Consumer mode',
      boardConfig: () => THREE_BY_THREE_CONFIG,
      createGame: (seed: number) => createGame(THREE_BY_THREE_CONFIG, seed),
      playerResult: (game: Game, forfeited = false): PlayerResult => ({
        outcome: forfeited ? 'forfeit' : (game.result()?.outcome ?? 'lost'),
        timeMs: forfeited ? null : (game.result()?.timeMs ?? null),
        safeCellsRevealed: game.view().revealedCount,
        threeBV: game.result()?.threeBV ?? 0,
      }),
      decide: (results): MatchOutcome => ({
        winnerIndex: results[0]?.outcome === 'won' ? 0 : null,
        reason: results[0]?.outcome === 'won' ? 'faster' : 'opponent-dnf',
      }),
    };

    const registry = new ModeRegistry();
    registry.register(mode);
    expect(registry.get(id)).toBe(mode);
    expect(registry.list()).toEqual([mode]);

    const game = registry.get(id).createGame(1);
    expect(game.view().width).toBe(3);
    const unfinished = mode.playerResult(game);
    expect(unfinished.outcome).toBe('lost');
    expect(unfinished.timeMs).toBeNull();
    expect(mode.decide([unfinished])).toEqual({ winnerIndex: null, reason: 'opponent-dnf' });
  });

  it('gives a registry from defaultModes that is new each time', () => {
    expect(defaultModes()).not.toBe(defaultModes());
  });

  it('plays a solo run through the registered time-attack mode and a mode of another difficulty', () => {
    const registered = defaultModes().get('time-attack');
    expect(registered.id).toBe('time-attack');
    expect(registered.boardConfig()).toEqual(PRESETS.beginner);

    const mode = new TimeAttackMode('intermediate');
    expect(mode.boardConfig()).toEqual(PRESETS.intermediate);
    const game = mode.createGame(7);
    const running = mode.playerResult(game);
    expect(running).toMatchObject({ outcome: 'lost', timeMs: null });
    expect(mode.decide([running])).toEqual({ winnerIndex: null, reason: 'opponent-dnf' });
    expect(mode.decide([mode.playerResult(game, true)])).toEqual({
      winnerIndex: null,
      reason: 'forfeit',
    });
  });

  it('plays a race through the registered race mode and ends it by the mode rules', () => {
    const registered = defaultModes().get('race');
    expect(registered.id).toBe('race');
    expect(registered.boardConfig()).toEqual(PRESETS.intermediate);

    const mode = new RaceMode('beginner');
    const a = mode.createGame(5);
    const b = mode.createGame(5);
    expect(a.view()).toEqual(b.view());
    const ra = mode.playerResult(a);
    const rb = mode.playerResult(b, true);
    expect(mode.decide([ra, rb])).toEqual({ winnerIndex: 0, reason: 'forfeit' });
    expect(mode.decide([rb, ra])).toEqual({ winnerIndex: 1, reason: 'forfeit' });
  });
});

describe('racing a recorded run with GhostPlayer, through the public entry point only (M4-T04)', () => {
  it('plays a recorded game back next to a live one on the same board and decides the race', () => {
    const mode = new RaceMode('beginner');
    const { board } = new SeededBoardGenerator().generate(PRESETS.beginner, 42);

    // The recorded run: a perfect player, one safe cell every 100 ms.
    const recorded = mode.createGame(42);
    let t = 0;
    for (let index = 0; index < cellCount(PRESETS.beginner); index += 1) {
      if (!board.isMine(index) && recorded.view().cells[index]?.state === 'hidden') {
        t += 100;
        recorded.apply({ type: 'reveal', index, t });
      }
    }
    const log: ReplayLog = {
      version: 1,
      config: PRESETS.beginner,
      seed: 42,
      commands: recorded.log(),
    };

    const ghost = new GhostPlayer(log);
    const live = mode.createGame(42);
    expect(ghost.advanceTo(0)).toEqual(live.view()); // the same opening
    ghost.advanceTo(Infinity);
    expect(ghost.result()).toEqual(recorded.result());

    // The player never finished: the ghost's finished result beats a DNF.
    const outcome = mode.decide([
      mode.playerResult(live),
      mode.playerResult(recorded), // scores like the ghost's own result would
    ]);
    expect(outcome).toEqual({ winnerIndex: 1, reason: 'opponent-dnf' });
  });

  it('refuses a log that the engine would not replay', () => {
    expect(() => new GhostPlayer({ version: 2 } as unknown as ReplayLog)).toThrow(
      InvalidReplayError,
    );
  });
});
