import { describe, expect, it } from 'vitest';
import { Game, PRESETS, RaceMode, TimeAttackMode, createGame } from '../index.js';
import type { BoardConfig, GameMode, MatchOutcome, ModeId, PlayerResult } from '../index.js';
import { ModeRegistry, defaultModes } from './registry.js';

// M4-T01: the registry is a plain lookup of rules by id. The modes here are hand-made stubs, so the registry
// must not care which mode it holds; `defaultModes` (M4-T02) is the one place that holds a real mode.

/** A stub mode: the beginner board, and a `decide` that always names player 0 so a test can tell it ran. */
function stubMode(id: ModeId, displayName = `stub ${id}`): GameMode {
  return {
    id,
    displayName,
    boardConfig: (): BoardConfig => PRESETS.beginner,
    createGame: (seed: number): Game => createGame(PRESETS.beginner, seed),
    playerResult: (game: Game, forfeited = false): PlayerResult => {
      const result = game.result();
      if (forfeited) {
        return {
          outcome: 'forfeit',
          timeMs: null,
          safeCellsRevealed: game.view().revealedCount,
          threeBV: 0,
        };
      }
      if (result === undefined) {
        return {
          outcome: 'lost',
          timeMs: null,
          safeCellsRevealed: game.view().revealedCount,
          threeBV: 0,
        };
      }
      return {
        outcome: result.outcome,
        timeMs: result.timeMs,
        safeCellsRevealed: result.safeCellsRevealed,
        threeBV: result.threeBV,
      };
    },
    decide: (): MatchOutcome => ({ winnerIndex: 0, reason: 'faster' }),
  };
}

describe('ModeRegistry', () => {
  it('starts empty', () => {
    expect(new ModeRegistry().list()).toEqual([]);
  });

  it('returns the very mode that was registered', () => {
    const registry = new ModeRegistry();
    const race = stubMode('race');
    registry.register(race);
    expect(registry.get('race')).toBe(race);
  });

  it('keeps several modes apart by id', () => {
    const registry = new ModeRegistry();
    const race = stubMode('race');
    const timeAttack = stubMode('time-attack');
    registry.register(race);
    registry.register(timeAttack);
    expect(registry.get('race')).toBe(race);
    expect(registry.get('time-attack')).toBe(timeAttack);
  });

  it('lists the modes in the order they were registered', () => {
    const registry = new ModeRegistry();
    const timeAttack = stubMode('time-attack');
    const race = stubMode('race');
    registry.register(timeAttack);
    registry.register(race);
    expect(registry.list()).toEqual([timeAttack, race]);
  });

  it('hands out a frozen copy from list(), so a caller cannot change the registry through it', () => {
    const registry = new ModeRegistry();
    registry.register(stubMode('race'));
    const listed = registry.list();
    expect(Object.isFrozen(listed)).toBe(true);
    expect(() => (listed as GameMode[]).push(stubMode('time-attack'))).toThrow(TypeError);
    registry.register(stubMode('time-attack'));
    expect(listed).toHaveLength(1);
    expect(registry.list()).toHaveLength(2);
  });

  it('rejects a second mode with the same id and keeps the first', () => {
    const registry = new ModeRegistry();
    const first = stubMode('race', 'first');
    registry.register(first);
    expect(() => registry.register(stubMode('race', 'second'))).toThrow(
      /^id: .*"race".*already registered/,
    );
    expect(registry.get('race')).toBe(first);
    expect(registry.list()).toEqual([first]);
  });

  it('rejects registering the same object twice', () => {
    const registry = new ModeRegistry();
    const race = stubMode('race');
    registry.register(race);
    expect(() => registry.register(race)).toThrow(/already registered/);
    expect(registry.list()).toHaveLength(1);
  });

  it('throws a RangeError that starts with "id" for an id nobody registered', () => {
    const registry = new ModeRegistry();
    registry.register(stubMode('race'));
    expect(() => registry.get('time-attack')).toThrow(RangeError);
    expect(() => registry.get('time-attack')).toThrow(
      /^id: no mode is registered with id "time-attack"/,
    );
  });

  it('does not mistake object prototype names for registered ids', () => {
    const registry = new ModeRegistry();
    for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(() => registry.get(name as ModeId)).toThrow(RangeError);
    }
  });

  it('keeps no state outside the instance: two registries never see each other', () => {
    const a = new ModeRegistry();
    const b = new ModeRegistry();
    a.register(stubMode('race'));
    expect(b.list()).toEqual([]);
    expect(() => b.get('race')).toThrow(RangeError);
    // the same id can be registered once in each
    b.register(stubMode('race'));
    expect(b.list()).toHaveLength(1);
  });

  it('lets a registered mode run a whole game: board, seed, result and decision', () => {
    const registry = new ModeRegistry();
    registry.register(stubMode('time-attack'));
    const mode = registry.get('time-attack');

    expect(mode.boardConfig()).toEqual(PRESETS.beginner);
    const game = mode.createGame(42);
    expect(game.view().status).toBe('ready');

    // an unfinished game that is not forfeited is a DNF; the contract of `playerResult` (M4-T01)
    const dnf = mode.playerResult(game);
    expect(dnf).toEqual({
      outcome: 'lost',
      timeMs: null,
      safeCellsRevealed: game.view().revealedCount,
      threeBV: 0,
    });
    expect(mode.playerResult(game, true).outcome).toBe('forfeit');

    expect(mode.decide([dnf])).toEqual({ winnerIndex: 0, reason: 'faster' });
  });
});

describe('defaultModes', () => {
  it('registers the solo mode on the beginner board and the race on the ranked board, in that order', () => {
    const registry = defaultModes();
    const solo = registry.get('time-attack');
    expect(solo).toBeInstanceOf(TimeAttackMode);
    expect((solo as TimeAttackMode).preset).toBe('beginner');
    expect(solo.boardConfig()).toEqual(PRESETS.beginner);
    const race = registry.get('race');
    expect(race).toBeInstanceOf(RaceMode);
    expect((race as RaceMode).preset).toBe('intermediate');
    expect(race.boardConfig()).toEqual(PRESETS.intermediate);
    expect(registry.list()).toEqual([solo, race]);
  });

  it('builds new mode objects on every call, so no 3BV record is shared between registries', () => {
    expect(defaultModes().get('time-attack')).not.toBe(defaultModes().get('time-attack'));
    const game = defaultModes().get('time-attack').createGame(1);
    expect(() => defaultModes().get('time-attack').playerResult(game)).toThrow(/^game/);
  });

  it('returns a registry, and a new one on every call', () => {
    const first = defaultModes();
    const second = defaultModes();
    expect(first).toBeInstanceOf(ModeRegistry);
    expect(first).not.toBe(second);
  });

  it('is not shared state: no mode object is handed out twice', () => {
    const first = defaultModes().list();
    const second = defaultModes().list();
    expect(first).toHaveLength(second.length);
    for (const mode of first) expect(second).not.toContain(mode);
    expect(() => defaultModes().register(stubMode('race', 'again'))).toThrow(/^id/);
  });
});
