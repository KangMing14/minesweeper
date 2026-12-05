import { PRESETS } from '@minesweeper/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeStorage } from '../../test/statsKit.js';
import { winLog } from '../../test/ghostKit.js';
import { createGhostStore } from './createGhostStore.js';
import { GHOSTS_STORAGE_KEY } from './LocalStorageGhostStore.js';

describe('createGhostStore', () => {
  const log = winLog(PRESETS.beginner, 42, 100);
  afterEach(() => {
    window.localStorage.clear();
  });

  it('uses the storage it is given', () => {
    const storage = new FakeStorage();
    createGhostStore(() => storage).offer('beginner', log);
    expect(storage.data.has(GHOSTS_STORAGE_KEY)).toBe(true);
  });

  it('uses the browser localStorage by default', () => {
    createGhostStore().offer('beginner', log);
    expect(window.localStorage.getItem(GHOSTS_STORAGE_KEY)).not.toBeNull();
    expect(createGhostStore().best('beginner')).toEqual(log);
  });

  it('falls back to memory when asking for the storage throws (blocked cookies)', () => {
    const store = createGhostStore(() => {
      throw new Error('SecurityError');
    });
    expect(store.offer('beginner', log)).toBe(true);
    expect(store.best('beginner')).toEqual(log);
  });

  it('falls back to memory when there is no storage at all', () => {
    const store = createGhostStore(() => null);
    expect(store.offer('beginner', log)).toBe(true);
    expect(store.best('beginner')).toEqual(log);
  });
});
