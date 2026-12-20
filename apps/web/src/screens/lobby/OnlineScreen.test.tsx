import { createGame } from '@minesweeper/engine';
import type { BoardConfig, Clock } from '@minesweeper/engine';
import { InMemoryTransport } from '@minesweeper/protocol';
import type { FinishedGameView, ServerMessage, Transport } from '@minesweeper/protocol';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnouncerContext } from '../../a11y/Announcer.js';
import { connectionOver, type ServerConnection } from '../../net/connect.js';
import { FakeRaceServer, liveViewOf } from '../../../test/remoteKit.js';
import {
  FakeClock,
  boardFacts,
  stubCanvasContext,
  stubFocusVisible,
  trackIntervals,
} from '../../../test/sessionKit.js';
import { OnlineScreen } from './OnlineScreen.js';

// M5-T07. The online flow from the player's side: connect, create or join, lobby, countdown, race, result, and
// the ways each can go wrong. The server is the stand-in of `test/remoteKit.ts` (the web app may not import the
// real one, ADR-001): it plays the real engine and speaks the real protocol, and the test says when it speaks.

const CONFIG: BoardConfig = { width: 6, height: 6, mineCount: 5 };
const SEED = 11;
const { mines } = boardFacts(CONFIG, SEED);
const URL = 'ws://test.local:3000/ws';

let clock: FakeClock;
let server: FakeRaceServer;
let serverEnd: Transport;
let connections: ServerConnection[];
let serverEnds: Transport[];
let spoken: string[];
let onMenu: ReturnType<typeof vi.fn<() => void>>;
let opened: number;
let intervals: ReturnType<typeof trackIntervals>;

beforeEach(() => {
  vi.useFakeTimers();
  intervals = trackIntervals();
  stubCanvasContext();
  stubFocusVisible(true);
  clock = new FakeClock();
  connections = [];
  serverEnds = [];
  spoken = [];
  opened = 0;
  onMenu = vi.fn<() => void>();
});
afterEach(() => {
  cleanup();
  intervals.restore();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A server on the other end of an in-memory pair: its clock reads 5000 when the client's reads 1000. */
function makeConnection(clockOfClient: Clock): Promise<ServerConnection> {
  const [clientEnd, end] = InMemoryTransport.pair();
  serverEnd = end;
  serverEnds.push(end);
  server = new FakeRaceServer(end, {
    config: CONFIG,
    seed: SEED,
    serverTimeMs: 5000,
    startedAtServerMs: 8000,
  });
  opened += 1;
  const connection = connectionOver(clientEnd, clockOfClient);
  connections.push(connection);
  return Promise.resolve(connection);
}

async function show(options: { strict?: boolean; fail?: string } = {}): Promise<void> {
  const ui = (
    <AnnouncerContext.Provider value={(text) => spoken.push(text)}>
      <OnlineScreen
        serverUrl={URL}
        clock={clock}
        onMenu={onMenu}
        createConnection={() =>
          options.fail === undefined
            ? makeConnection(clock)
            : (opened++, Promise.reject(new Error(options.fail)))
        }
      />
    </AnnouncerContext.Provider>
  );
  render(options.strict === true ? <StrictMode>{ui}</StrictMode> : ui);
  await act(async () => {
    await Promise.resolve();
  });
}

const frame = (message: ServerMessage): void => {
  act(() => {
    server.send(message);
  });
};
const lobbyFrame = (...players: [string, boolean][]): ServerMessage => ({
  type: 'lobby',
  code: 'ABC234',
  players: players.map(([id, ready]) => ({ id, ready })),
});
const welcomed = async (): Promise<void> => {
  await show();
  act(() => {
    server.welcome('p1');
  });
};
const click = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const sent = (type: string): unknown[] => server.received.filter((m) => m.type === type);

describe('connecting', () => {
  it('says hello and shows that it is connecting, then connected after the welcome', async () => {
    await show();
    expect(server.received[0]).toEqual({ type: 'hello', protocol: expect.any(Number) });
    expect(screen.getByText('Connecting to the server…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create match' })).toBeNull();
    act(() => {
      server.welcome('p1');
    });
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create match' })).toBeTruthy();
    expect(spoken).toContain('Connected to the server.');
  });

  it('tells the player when the server cannot be reached, and what to check', async () => {
    await show({ fail: 'could not connect to the server' });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Couldn’t reach the server at ws://test.local:3000/ws');
    expect(alert.textContent).toContain('ALLOWED_ORIGINS');
    expect(screen.getByText('Not connected')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Can’t connect' })).toBeTruthy();
  });

  it('tries again on request, and goes back to the menu', async () => {
    await show({ fail: 'could not connect to the server' });
    const before = opened;
    click('Try again');
    await act(async () => {
      await Promise.resolve();
    });
    expect(opened).toBe(before + 1);
    click('Back to menu');
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it('a server that refuses this page’s protocol version is a failed connection with the reload advice', async () => {
    await show();
    frame({ type: 'error', code: 'protocol-mismatch', message: 'x' });
    expect(screen.getByRole('alert').textContent).toMatch(/reload the page/i);
    expect(screen.getByRole('heading', { name: 'Can’t connect' })).toBeTruthy();
  });

  it('does not leave a connection open when the screen goes away, also under StrictMode', async () => {
    await show({ strict: true });
    // StrictMode runs the effect twice: the first connection is let go, the second is live.
    expect(connections.length).toBeGreaterThanOrEqual(2);
    expect(serverEnds.filter((end) => end.isOpen)).toHaveLength(1);
    cleanup();
    expect(serverEnds.filter((end) => end.isOpen)).toHaveLength(0);
  });
});

describe('creating and joining', () => {
  it('creates a race on the chosen difficulty', async () => {
    await welcomed();
    expect((screen.getByLabelText('Difficulty') as HTMLSelectElement).value).toBe('beginner');
    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'intermediate' } });
    click('Create match');
    expect(sent('create')).toEqual([{ type: 'create', modeId: 'race', preset: 'intermediate' }]);
  });

  it('joins with a code, read without spaces and in capitals', async () => {
    await welcomed();
    fireEvent.change(screen.getByLabelText('Match code'), { target: { value: '  abc234 ' } });
    click('Join match');
    expect(sent('join')).toEqual([{ type: 'join', code: 'ABC234' }]);
  });

  it('joins when Enter is pressed in the code field', async () => {
    await welcomed();
    const input = screen.getByLabelText('Match code');
    fireEvent.change(input, { target: { value: 'ABC234' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(sent('join')).toHaveLength(1);
  });

  it('asks for a code instead of sending an empty one', async () => {
    await welcomed();
    click('Join match');
    expect(sent('join')).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toBe('Enter the code your friend shared.');
    expect(document.activeElement).toBe(screen.getByLabelText('Match code'));
  });

  it.each([
    ['unknown-code', /No match has that code\. Check the code and try again\./],
    ['match-full', /already has two players/],
    ['no-free-code', /server is busy/],
  ])('shows a useful message for %s and stays on the same screen', async (code, text) => {
    await welcomed();
    fireEvent.change(screen.getByLabelText('Match code'), { target: { value: 'ZZZ999' } });
    click('Join match');
    frame({ type: 'error', code, message: 'raw server text 7f3a' });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(text);
    expect(alert.textContent).not.toContain('7f3a');
    expect(screen.getByRole('button', { name: 'Join match' })).toBeTruthy();
  });

  it('clears the message once the match moves on', async () => {
    await welcomed();
    frame({ type: 'error', code: 'unknown-code', message: 'No match has that code.' });
    expect(screen.getByRole('alert')).toBeTruthy();
    frame(lobbyFrame(['p1', false]));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the lobby', () => {
  async function inLobby(...players: [string, boolean][]): Promise<void> {
    await welcomed();
    frame(
      lobbyFrame(...(players.length === 0 ? ([['p1', false]] as [string, boolean][]) : players)),
    );
  }

  it('shows the code to share, and the players with their state', async () => {
    await inLobby(['p1', false]);
    expect(screen.getByRole('heading', { name: 'Match lobby' })).toBeTruthy();
    expect(screen.getByLabelText('Match code, shared with your friend').textContent).toBe('ABC234');
    expect(screen.getByText('Waiting for another player to join.')).toBeTruthy();
    const players = within(screen.getByRole('list', { name: 'Players' })).getAllByRole('listitem');
    expect(players.map((p) => p.textContent)).toEqual(['YouNot ready']);
    expect(spoken.some((text) => text.startsWith('Match code A B C 2 3 4'))).toBe(true);
  });

  it('copies the code', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await inLobby();
    click('Copy code');
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith('ABC234');
    expect(spoken).toContain('Code copied.');
    expect(screen.getByRole('button', { name: 'Code copied' })).toBeTruthy();
  });

  it('says so when the browser will not copy, and the code stays selectable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await inLobby();
    click('Copy code');
    expect(screen.getByText('Couldn’t copy. Select the code and copy it by hand.')).toBeTruthy();
  });

  it('announces the other player joining and becoming ready', async () => {
    await inLobby(['p1', false]);
    frame(lobbyFrame(['p1', false], ['p2', false]));
    expect(spoken).toContain('The other player joined.');
    expect(screen.queryByText('Waiting for another player to join.')).toBeNull();
    frame(lobbyFrame(['p1', false], ['p2', true]));
    expect(spoken).toContain('The other player is ready.');
    const players = within(screen.getByRole('list', { name: 'Players' })).getAllByRole('listitem');
    expect(players.map((p) => p.textContent)).toEqual(['YouNot ready', 'Other playerReady']);
  });

  it('sends ready once, and then says what it is waiting for', async () => {
    await inLobby(['p1', false], ['p2', false]);
    click('I’m ready');
    expect(sent('ready')).toHaveLength(1);
    frame(lobbyFrame(['p1', true], ['p2', false]));
    expect(screen.queryByRole('button', { name: 'I’m ready' })).toBeNull();
    expect(screen.getByText('You’re ready. Waiting for the other player.')).toBeTruthy();
  });

  it('can be ready before anyone joins, and says what is missing', async () => {
    await inLobby(['p1', true]);
    expect(screen.getByText('You’re ready. Waiting for another player to join.')).toBeTruthy();
  });

  it('leaves to the menu, and the connection is closed when the screen goes', async () => {
    await inLobby();
    click('Leave match');
    expect(onMenu).toHaveBeenCalledTimes(1);
    cleanup();
    expect(serverEnd.isOpen).toBe(false);
  });
});

describe('the countdown', () => {
  async function counting(): Promise<void> {
    await welcomed();
    frame(lobbyFrame(['p1', true], ['p2', true]));
    frame({ type: 'countdown', startsAtServerMs: 8000 });
  }
  const shown = (): string => screen.getByTestId('online-countdown').textContent ?? '';

  it('counts down from the server’s start signal, on the server’s clock', async () => {
    await counting();
    expect(screen.getByRole('heading', { name: 'Get ready' })).toBeTruthy();
    expect(shown()).toBe('3');
    act(() => {
      clock.advance(1000);
      vi.advanceTimersByTime(100);
    });
    expect(shown()).toBe('2');
    act(() => {
      clock.advance(1000);
      vi.advanceTimersByTime(100);
    });
    expect(shown()).toBe('1');
    expect(spoken).toEqual(expect.arrayContaining(['Race starts in 3.', '2.', '1.']));
  });

  it('shows Go while waiting for the board, and never goes below 1 early', async () => {
    await counting();
    act(() => {
      clock.advance(2999);
      vi.advanceTimersByTime(100);
    });
    expect(shown()).toBe('1');
    act(() => {
      clock.advance(1);
      vi.advanceTimersByTime(100);
    });
    expect(shown()).toBe('Go');
  });

  it('leaves no timer behind', async () => {
    await counting();
    cleanup();
    expect(intervals.live()).toBe(0);
  });
});

describe('the race', () => {
  async function racing(): Promise<void> {
    await welcomed();
    frame(lobbyFrame(['p1', true], ['p2', true]));
    frame({ type: 'countdown', startsAtServerMs: 8000 });
    act(() => {
      clock.advance(3000);
      server.start();
    });
  }
  const mid = (): number => 21;

  it('shows the board, the clock and two lanes, and says go', async () => {
    await racing();
    expect(screen.getByRole('heading', { name: 'Race' })).toBeTruthy();
    expect(screen.getByRole('application').getAttribute('aria-label')).toBe(
      'Minesweeper board, 6 by 6',
    );
    expect(screen.getByRole('progressbar', { name: 'You' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Other player' })).toBeTruthy();
    expect(screen.getByText('Time')).toBeTruthy();
    expect(screen.getByText('Mines left')).toBeTruthy();
    expect(spoken).toContain('Go. Racing on a 6 by 6 board with 5 mines.');
  });

  it('never shows the opponent’s cells: one board, and the opponent is a count', async () => {
    const { container } = (await racing(), { container: document.body });
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
    act(() => {
      server.send({ type: 'opponentProgress', revealed: 12 });
      vi.advanceTimersByTime(100);
    });
    const bar = screen.getByRole('progressbar', { name: 'Other player' });
    expect(bar.getAttribute('aria-valuenow')).toBe('12');
    expect(bar.getAttribute('aria-valuetext')).toBe('12 of 31 safe cells');
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
  });

  it('sends the player’s moves from the keyboard, without a time', async () => {
    await racing();
    const board = screen.getByRole('application');
    fireEvent.focus(board);
    fireEvent.keyDown(board, { key: ' ' });
    const cmds = sent('cmd') as { seq: number; action: { type: string; index: number } }[];
    expect(cmds).toHaveLength(1);
    expect(cmds[0]).toEqual({ type: 'cmd', seq: 1, action: { type: 'reveal', index: mid() } });
  });

  it('says that the run is over after a mine, and waits for the match', async () => {
    await racing();
    const session = connections.at(-1)?.session;
    act(() => {
      session?.dispatch({ type: 'reveal', index: mines[0] ?? 0 });
    });
    expect(spoken.at(-1)).toBe('You hit a mine. Game over.');
    expect(
      screen.getByText(
        'You hit a mine. The match ends when the other player finishes or hits a mine.',
      ),
    ).toBeTruthy();
    // The board takes no more moves.
    const board = screen.getByRole('application');
    fireEvent.keyDown(board, { key: ' ' });
    expect(sent('cmd')).toHaveLength(1);
  });

  it('shows a refused move as a message, not as a crash', async () => {
    await racing();
    frame({ type: 'error', code: 'bad-sequence', message: 'x' });
    expect(screen.getByRole('alert').textContent).toMatch(/out of order/);
  });

  it('tells the player when the connection is lost mid-race', async () => {
    await racing();
    act(() => {
      serverEnd.close(1006);
    });
    expect(screen.getByRole('heading', { name: 'Connection lost' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/connection to the server was lost/);
    expect(screen.getByText('Disconnected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New match' })).toBeTruthy();
    click('Back to menu');
    expect(onMenu).toHaveBeenCalled();
  });

  it('stops its timer and listeners when the race ends', async () => {
    await racing();
    sendResult(0, 'faster', [won(9_000), won(12_000)], 'won');
    cleanup();
    expect(intervals.live()).toBe(0);
  });
});

const won = (timeMs: number, safe = 31): Record<string, unknown> => ({
  outcome: 'won',
  timeMs,
  safeCellsRevealed: safe,
  threeBV: 14,
});
const lost = (safe: number): Record<string, unknown> => ({
  outcome: 'lost',
  timeMs: null,
  safeCellsRevealed: safe,
  threeBV: 14,
});

function sendResult(
  winnerIndex: 0 | 1 | null,
  reason: 'faster' | 'opponent-dnf' | 'progress' | 'tie' | 'forfeit',
  results: Record<string, unknown>[],
  status: 'won' | 'lost' | 'playing',
): void {
  const view = {
    ...liveViewOf(server.game.view()),
    status,
    exposedMines: [...mines].sort((a, b) => a - b),
  } as unknown as FinishedGameView;
  frame({ type: 'result', outcome: { winnerIndex, reason }, results, view } as ServerMessage);
}

describe('the result', () => {
  async function finished(
    winnerIndex: 0 | 1 | null,
    reason: 'faster' | 'opponent-dnf' | 'progress' | 'tie' | 'forfeit',
    results: Record<string, unknown>[],
    status: 'won' | 'lost' | 'playing',
  ): Promise<void> {
    await welcomed();
    frame(lobbyFrame(['p1', true], ['p2', true]));
    frame({ type: 'countdown', startsAtServerMs: 8000 });
    act(() => {
      clock.advance(3000);
      server.start();
    });
    sendResult(winnerIndex, reason, results, status);
  }

  it('says who won and how, in a heading that has the focus', async () => {
    await finished(0, 'faster', [won(9_000), won(12_500)], 'won');
    const heading = screen.getByRole('heading', { name: 'You won' });
    expect(document.activeElement).toBe(heading);
    expect(
      screen.getByText('You cleared the board in 9.000 s, 3.500 s faster than the other player.'),
    ).toBeTruthy();
  });

  it('words a loss from the player’s own seat (the second seat here)', async () => {
    await welcomed();
    frame(lobbyFrame(['p2', true], ['p1', true]));
    frame({ type: 'countdown', startsAtServerMs: 8000 });
    act(() => {
      clock.advance(3000);
      server.start();
    });
    sendResult(0, 'faster', [won(9_000), won(12_500)], 'won');
    expect(screen.getByRole('heading', { name: 'The other player won' })).toBeTruthy();
  });

  it('shows a table of both players and the finished board with the layout the server released', async () => {
    await finished(1, 'opponent-dnf', [lost(12), won(20_000)], 'lost');
    expect(screen.getByRole('heading', { name: 'You hit a mine' })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Match summary' });
    expect(within(table).getByText('Did not finish')).toBeTruthy();
    expect(within(table).getByText('20.000 s')).toBeTruthy();
    expect(within(table).getByText('12 of 31')).toBeTruthy();
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'Finished board, 6 by 6. You hit a mine.',
    );
  });

  it('shows no opponent board here either', async () => {
    await finished(null, 'tie', [won(5_000), won(5_000)], 'won');
    expect(screen.getByRole('heading', { name: 'It’s a tie' })).toBeTruthy();
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
  });

  it('plays again on a fresh connection, and goes back to the menu', async () => {
    await finished(0, 'faster', [won(9_000), won(12_500)], 'won');
    const before = opened;
    click('New match');
    await act(async () => {
      await Promise.resolve();
    });
    expect(opened).toBe(before + 1);
    expect(screen.getByText('Connecting to the server…')).toBeTruthy();
    click('Back to menu');
    expect(onMenu).toHaveBeenCalled();
  });

  it('shows how long the server took to answer the player’s commands, once the match is over (M5-T08)', async () => {
    await welcomed();
    frame(lobbyFrame(['p1', true], ['p2', true]));
    frame({ type: 'countdown', startsAtServerMs: 8000 });
    act(() => {
      clock.advance(3000);
      server.start();
    });
    const opening = createGame(CONFIG, SEED).view();
    const first = boardFacts(CONFIG, SEED).safe.find(
      (index) => opening.cells[index]?.state === 'hidden',
    ) as number;
    server.hold = true;
    act(() => {
      connections[0]?.session.dispatch({ type: 'reveal', index: first });
      clock.advance(12);
      server.flush();
    });
    sendResult(0, 'faster', [won(9_000), won(12_500)], 'won');
    expect(screen.getByTestId('online-round-trip').textContent).toBe(
      'Round trip to the server: median 12.0 ms, 95th percentile 12.0 ms, slowest 12.0 ms, over 1 command.',
    );
  });

  it('shows no round trip line when the player sent no command', async () => {
    await finished(0, 'faster', [won(9_000), won(12_500)], 'won');
    expect(screen.queryByTestId('online-round-trip')).toBeNull();
  });

  it('keeps the result when the server closes the connection afterwards', async () => {
    await finished(0, 'faster', [won(9_000), won(12_500)], 'won');
    act(() => {
      serverEnd.close(1000);
    });
    expect(screen.getByRole('heading', { name: 'You won' })).toBeTruthy();
  });
});
