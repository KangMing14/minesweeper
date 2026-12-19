import { describe, expect, it } from 'vitest';
import { createAppStore } from './appStore.js';

// M5-T07. The online flow is one screen of the client (`online`): its lobby, race and result are phases of that
// screen, because the connection they share is a live object and not store state.

describe('the online screen in the store', () => {
  it('opens from the menu and leaves to the menu', () => {
    const store = createAppStore();
    expect(store.getState().startOnline()).toBe(true);
    expect(store.getState().screen).toBe('online');
    expect(store.getState().toMenu()).toBe(true);
    expect(store.getState().screen).toBe('menu');
  });

  it('is refused anywhere but the menu, and changes nothing when refused', () => {
    const store = createAppStore({ newSeed: () => 7 });
    store.getState().startGame('beginner');
    const before = store.getState();
    expect(store.getState().startOnline()).toBe(false);
    expect(store.getState()).toBe(before);
  });

  it('keeps no game on the board: a solo game never starts from it', () => {
    const store = createAppStore();
    store.getState().startOnline();
    expect(store.getState().presetId).toBeNull();
    expect(store.getState().seed).toBeNull();
    expect(store.getState().newGame()).toBe(false);
    expect(store.getState().retryGame()).toBe(false);
    expect(store.getState().startGame('beginner')).toBe(false);
  });
});
