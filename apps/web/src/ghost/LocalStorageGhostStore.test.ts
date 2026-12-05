import { PRESETS } from '@minesweeper/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeStorage } from '../../test/statsKit.js';
import { lossLog, winLog } from '../../test/ghostKit.js';
import { GHOSTS_STORAGE_KEY, LocalStorageGhostStore } from './LocalStorageGhostStore.js';
import { MAX_GHOST_STORAGE_CHARS } from './ghostData.js';

// M4-T04. The parts that only a storage-backed store has: one versioned blob under one key, other tabs, and
// everything that can go wrong with the storage.
const blob = (storage: FakeStorage): unknown =>
  JSON.parse(storage.data.get(GHOSTS_STORAGE_KEY) ?? 'null');

const slow = (): ReturnType<typeof winLog> => winLog(PRESETS.beginner, 42, 300);
const fast = (): ReturnType<typeof winLog> => winLog(PRESETS.beginner, 7, 100);

describe('LocalStorageGhostStore', () => {
  afterEach(() => {
    expect(Object.hasOwn(Object.prototype, 'commands')).toBe(false);
  });

  it('keeps everything in one versioned JSON blob under one key', () => {
    const storage = new FakeStorage();
    const store = new LocalStorageGhostStore(storage);
    store.offer('beginner', slow());
    store.offer('intermediate', winLog(PRESETS.intermediate, 5, 100));
    expect([...storage.data.keys()]).toEqual([GHOSTS_STORAGE_KEY]);
    expect(blob(storage)).toMatchObject({ version: 1, ghosts: { beginner: {}, intermediate: {} } });
  });

  it('shows the ghost again to a new store on the same storage (a reload)', () => {
    const storage = new FakeStorage();
    new LocalStorageGhostStore(storage).offer('beginner', slow());
    expect(new LocalStorageGhostStore(storage).best('beginner')).toEqual(slow());
  });

  it('sees what another tab wrote since it last looked, and judges the next offer by it', () => {
    const storage = new FakeStorage();
    const a = new LocalStorageGhostStore(storage);
    const b = new LocalStorageGhostStore(storage);
    expect(a.offer('beginner', slow())).toBe(true);
    expect(b.offer('beginner', fast())).toBe(true);
    expect(a.best('beginner')).toEqual(fast());
    expect(a.offer('beginner', slow())).toBe(false);
  });

  it('ignores a blob that is corrupt or of another version, and replaces it at the next ghost', () => {
    for (const junk of ['not json', '{"version":2,"ghosts":{}}', '{"version":1}', '[]']) {
      const storage = new FakeStorage();
      storage.data.set(GHOSTS_STORAGE_KEY, junk);
      const store = new LocalStorageGhostStore(storage);
      expect(store.best('beginner')).toBeNull();
      expect(store.offer('beginner', slow())).toBe(true);
      expect(blob(storage)).toMatchObject({ version: 1, ghosts: { beginner: {} } });
      expect(new LocalStorageGhostStore(storage).best('beginner')).toEqual(slow());
    }
  });

  it('discards a bad entry (a loss, a log that was edited, a wrong board) and keeps a good one', () => {
    const storage = new FakeStorage();
    const edited = { ...slow(), commands: slow().commands.slice(0, 2) };
    storage.data.set(
      GHOSTS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        ghosts: {
          beginner: edited,
          intermediate: winLog(PRESETS.intermediate, 5, 100),
          expert: lossLog(PRESETS.expert, 3),
        },
      }),
    );
    const store = new LocalStorageGhostStore(storage);
    expect(store.best('beginner')).toBeNull();
    expect(store.best('intermediate')).toEqual(winLog(PRESETS.intermediate, 5, 100));
    expect(store.best('expert')).toBeNull();
  });

  it('discards a blob above the size cap and replaces it at the next ghost', () => {
    const storage = new FakeStorage();
    const huge =
      JSON.stringify({ version: 1, ghosts: { beginner: slow() } }) +
      ' '.repeat(MAX_GHOST_STORAGE_CHARS);
    storage.data.set(GHOSTS_STORAGE_KEY, huge);
    const store = new LocalStorageGhostStore(storage);
    expect(store.best('beginner')).toBeNull();
    expect(store.offer('beginner', fast())).toBe(true);
    expect((storage.data.get(GHOSTS_STORAGE_KEY) ?? '').length).toBeLessThan(
      MAX_GHOST_STORAGE_CHARS,
    );
  });

  it('keeps the ghost in memory when the storage cannot be read, and when it cannot be written', () => {
    const storage = new FakeStorage();
    const store = new LocalStorageGhostStore(storage);
    storage.failReads = true;
    expect(store.best('beginner')).toBeNull();
    expect(store.offer('beginner', slow())).toBe(true);
    expect(store.best('beginner')).toEqual(slow());
    storage.failReads = false;
    storage.failWrites = true;
    expect(store.offer('beginner', fast())).toBe(true);
    expect(store.best('beginner')).toEqual(fast());
    storage.failWrites = false;
    store.offer('intermediate', winLog(PRESETS.intermediate, 5, 100));
    expect(new LocalStorageGhostStore(storage).best('beginner')).toEqual(fast());
  });

  it('works on a storage that starts to throw later', () => {
    const storage = new FakeStorage();
    const store = new LocalStorageGhostStore(storage);
    store.offer('beginner', slow());
    storage.failReads = true;
    storage.failWrites = true;
    expect(store.best('beginner')).toEqual(slow());
    expect(() => store.offer('beginner', fast())).not.toThrow();
  });

  it('uses the key it is given', () => {
    const storage = new FakeStorage();
    new LocalStorageGhostStore(storage, 'other.key').offer('beginner', slow());
    expect([...storage.data.keys()]).toEqual(['other.key']);
  });
});
