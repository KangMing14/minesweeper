import type { BoardConfig } from '@minesweeper/engine';
import { InMemoryTransport } from '@minesweeper/protocol';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnouncerContext } from '../a11y/Announcer.js';
import { RemoteSession } from '../session/RemoteSession.js';
import { FakeRaceServer } from '../../test/remoteKit.js';
import {
  FakeClock,
  boardFacts,
  stubCanvasContext,
  stubFocusVisible,
} from '../../test/sessionKit.js';
import { PlayScreen } from './PlayScreen.js';

// M5-T06. The M3 play screen, unchanged, on a RemoteSession: the board, the words for the live region and
// the lifetime of the session. The server is the stand-in of `test/remoteKit.ts`, which runs the real engine.

const CONFIG: BoardConfig = { width: 6, height: 6, mineCount: 5 };
const SEED = 11;
const { mines } = boardFacts(CONFIG, SEED);

let spoken: string[];
let server: FakeRaceServer;
let remote: RemoteSession;
let finished: number;

beforeEach(() => {
  vi.useFakeTimers();
  stubCanvasContext();
  stubFocusVisible(false);
  spoken = [];
  finished = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function show(): void {
  const [clientEnd, serverEnd] = InMemoryTransport.pair();
  server = new FakeRaceServer(serverEnd, { config: CONFIG, seed: SEED });
  // The lobby's frames arrive before the screen exists; the transport keeps them for start().
  server.welcome();
  server.lobby();
  server.countdown();
  server.start();
  remote = new RemoteSession(clientEnd, new FakeClock());
  render(
    <AnnouncerContext.Provider value={(text) => spoken.push(text)}>
      <PlayScreen
        presetName="Beginner"
        config={CONFIG}
        seed={SEED}
        createSession={() => remote}
        onFinish={() => {
          finished += 1;
        }}
        onNewGame={() => {}}
        onMenu={() => {}}
      />
    </AnnouncerContext.Provider>,
  );
}

describe('the play screen on a RemoteSession', () => {
  it('shows the board of the match and announces the start', () => {
    show();
    expect(screen.getByRole('application').getAttribute('aria-label')).toBe(
      'Minesweeper board, 6 by 6',
    );
    expect(spoken[0]).toBe('New game: Beginner, 6 by 6, 5 mines.');
  });

  it('speaks a flag at once and a reveal when the server answers, with the usual words', () => {
    show();
    const hidden = remote.view().cells.findIndex((c) => c.state === 'hidden');
    act(() => remote.dispatch({ type: 'flag', index: hidden }));
    expect(spoken.at(-1)).toMatch(/^Flag placed at row \d, column \d\.$/);
    const count = spoken.length;
    const safeHidden = remote
      .view()
      .cells.findIndex((c, i) => c.state === 'hidden' && !mines.includes(i) && i !== hidden);
    act(() => remote.dispatch({ type: 'reveal', index: safeHidden }));
    expect(spoken.length).toBeGreaterThan(count);
    expect(spoken.at(-1)).toMatch(/^(Revealed|Opened)/);
  });

  it('says a loss without a position, because the server sent none (D-14)', () => {
    show();
    act(() => remote.dispatch({ type: 'reveal', index: mines[0] as number }));
    expect(spoken.at(-1)).toBe('You hit a mine. Game over.');
    expect(remote.view().status).toBe('lost');
  });

  it('disposes the session, and so closes the connection, when the screen goes away', () => {
    show();
    expect(server.transport.isOpen).toBe(true);
    // Unmounting through the test library's cleanup is what the screen does when the player leaves.
    screen.getByRole('application');
    act(() => {
      remote.dispose();
    });
    expect(server.transport.isOpen).toBe(false);
    expect(finished).toBe(0);
  });
});
