import { InMemoryTransport } from '@minesweeper/protocol';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeRaceServer } from '../test/remoteKit.js';
import { FakeClock, stubCanvasContext } from '../test/sessionKit.js';
import { App } from './App.js';
import { connectionOver } from './net/connect.js';
import { createAppStore } from './state/appStore.js';
import { MemoryGhostStore } from './ghost/MemoryGhostStore.js';
import { MemoryStatsStore } from './stats/MemoryStatsStore.js';

// M5-T07. The app offers the online race from the menu, opens the lobby on a connection of its own, and goes
// back to the menu with the connection closed.

beforeEach(() => {
  vi.useFakeTimers();
  stubCanvasContext();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup() {
  const clock = new FakeClock();
  const ends: FakeRaceServer[] = [];
  const store = createAppStore();
  render(
    <App
      store={store}
      statsStore={new MemoryStatsStore()}
      ghostStore={new MemoryGhostStore()}
      serverUrl="ws://test.local:3000/ws"
      clock={clock}
      createConnection={() => {
        const [clientEnd, serverEnd] = InMemoryTransport.pair();
        ends.push(
          new FakeRaceServer(serverEnd, {
            config: { width: 6, height: 6, mineCount: 5 },
            seed: 11,
          }),
        );
        return Promise.resolve(connectionOver(clientEnd, clock));
      }}
    />,
  );
  return { ends, store };
}

describe('App online wiring', () => {
  it('offers the online race on the menu and opens the lobby', async () => {
    const { ends, store } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Race online' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(store.getState().screen).toBe('online');
    expect(ends).toHaveLength(1);
    act(() => {
      ends[0]?.welcome('p1');
    });
    expect(screen.getByRole('button', { name: 'Create match' })).toBeTruthy();
  });

  it('goes back to the menu, closing the connection', async () => {
    const { ends, store } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Race online' }));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      ends[0]?.welcome('p1');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back to menu' }));
    expect(store.getState().screen).toBe('menu');
    expect(ends[0]?.transport.isOpen).toBe(false);
    expect(screen.getByRole('button', { name: 'Race online' })).toBeTruthy();
  });

  it('keeps R and Shift+R out of the online screen: it is not inside the solo game region', async () => {
    const { store } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Race online' }));
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.keyDown(document.body, { key: 'r' });
    expect(store.getState().screen).toBe('online');
  });
});
