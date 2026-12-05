import { GhostPlayer, PRESETS } from '@minesweeper/engine';
import type { ReplayLog } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { FakeStorage } from '../../test/statsKit.js';
import { lossLog, winLog, winTime } from '../../test/ghostKit.js';
import type { GhostStore } from './GhostStore.js';
import { LocalStorageGhostStore } from './LocalStorageGhostStore.js';
import { MemoryGhostStore } from './MemoryGhostStore.js';
import { MAX_GHOST_STORAGE_CHARS } from './ghostData.js';

// M4-T04. What every `GhostStore` must do, whatever it keeps the runs in. The store keeps the best run of each
// preset: the fastest win. A loss is not a ghost, and a log that does not replay is not either.
describe.each<[string, () => GhostStore]>([
  ['MemoryGhostStore', () => new MemoryGhostStore()],
  ['LocalStorageGhostStore', () => new LocalStorageGhostStore(new FakeStorage())],
])('%s (the GhostStore contract)', (_name, make) => {
  it('has no ghost for a preset that was never won', () => {
    expect(make().best('beginner')).toBeNull();
  });

  it('keeps a won run, and gives back a log that a ghost can play to the same end', () => {
    const store = make();
    const log = winLog(PRESETS.beginner, 42, 100);
    expect(store.offer('beginner', log)).toBe(true);
    const best = store.best('beginner');
    expect(best).toEqual(log);
    const ghost = new GhostPlayer(best as ReplayLog);
    ghost.advanceTo(Infinity);
    expect(ghost.result()).toMatchObject({ outcome: 'won', timeMs: winTime(log) });
  });

  it('replaces the ghost only for a faster win, never for a slower or an equal one', () => {
    const store = make();
    const slow = winLog(PRESETS.beginner, 42, 200);
    const fast = winLog(PRESETS.beginner, 7, 100);
    expect(store.offer('beginner', slow)).toBe(true);
    expect(store.offer('beginner', winLog(PRESETS.beginner, 8, 300))).toBe(false);
    expect(store.best('beginner')).toEqual(slow);
    expect(store.offer('beginner', slow)).toBe(false);
    expect(store.offer('beginner', fast)).toBe(true);
    expect(store.best('beginner')).toEqual(fast);
  });

  it('does not keep a lost run', () => {
    const store = make();
    expect(store.offer('beginner', lossLog())).toBe(false);
    expect(store.best('beginner')).toBeNull();
  });

  it('keeps one ghost per preset', () => {
    const store = make();
    const beginner = winLog(PRESETS.beginner, 42, 100);
    const intermediate = winLog(PRESETS.intermediate, 42, 100);
    expect(store.offer('beginner', beginner)).toBe(true);
    expect(store.offer('intermediate', intermediate)).toBe(true);
    expect(store.best('beginner')).toEqual(beginner);
    expect(store.best('intermediate')).toEqual(intermediate);
    expect(store.best('expert')).toBeNull();
  });

  it('refuses a log made for another board than the preset, and a preset that does not exist', () => {
    const store = make();
    const beginner = winLog(PRESETS.beginner, 42, 100);
    expect(store.offer('intermediate', beginner)).toBe(false);
    expect(store.best('intermediate')).toBeNull();
    for (const preset of ['huge', 'constructor', '__proto__', 'toString', '']) {
      expect(store.offer(preset, beginner)).toBe(false);
      expect(store.best(preset)).toBeNull();
    }
  });

  it('never throws on a log that does not replay, and keeps the ghost it had', () => {
    const store = make();
    const good = winLog(PRESETS.beginner, 42, 100);
    store.offer('beginner', good);
    const first = good.commands[0];
    const bad: unknown[] = [
      null,
      undefined,
      'a log',
      { version: 2 },
      { ...good, seed: -1 },
      { ...good, commands: [...good.commands, ...good.commands] },
      { ...good, commands: first === undefined ? [] : [first, first] },
      { ...good, commands: good.commands.slice(0, 3) },
    ];
    for (const log of bad) {
      expect(store.offer('beginner', log as ReplayLog)).toBe(false);
    }
    expect(store.best('beginner')).toEqual(good);
  });

  it('keeps its own copy: changing the offered log afterwards changes nothing', () => {
    const store = make();
    const commands = [...winLog(PRESETS.beginner, 42, 100).commands];
    const log: ReplayLog = { ...winLog(PRESETS.beginner, 42, 100), commands };
    store.offer('beginner', log);
    commands.length = 0;
    expect(store.best('beginner')).toEqual(winLog(PRESETS.beginner, 42, 100));
  });

  it('hands out a frozen log, so a caller cannot change the stored ghost', () => {
    const store = make();
    store.offer('beginner', winLog(PRESETS.beginner, 42, 100));
    const best = store.best('beginner') as ReplayLog;
    expect(Object.isFrozen(best)).toBe(true);
    expect(Object.isFrozen(best.config)).toBe(true);
    expect(Object.isFrozen(best.commands)).toBe(true);
    expect(Object.isFrozen(best.commands[0])).toBe(true);
  });

  it('does not keep a run that would pass the size cap, and keeps the one it had', () => {
    const store = make();
    const small = winLog(PRESETS.beginner, 42, 200);
    store.offer('beginner', small);
    // A faster win that is long: thousands of flag toggles on one cell change nothing about the board.
    const long = winLog(PRESETS.beginner, 42, 100, 14_000);
    expect(JSON.stringify(long).length).toBeGreaterThan(MAX_GHOST_STORAGE_CHARS);
    expect(store.offer('beginner', long)).toBe(false);
    expect(store.best('beginner')).toEqual(small);
  });
});
