import { MAX_REPLAY_COMMANDS, createGame } from '@minesweeper/engine';
import type { BoardConfig } from '@minesweeper/engine';
import { InMemoryTransport, encodeMessage } from '@minesweeper/protocol';
import type { ServerMessage } from '@minesweeper/protocol';
import { describe, expect, it, vi } from 'vitest';
import { FakeClock, boardFacts } from '../../test/sessionKit.js';
import { FakeRaceServer, liveViewOf } from '../../test/remoteKit.js';
import type { FakeServerOptions } from '../../test/remoteKit.js';
import type { SessionEvent } from './GameSession.js';
import { LocalSession } from './LocalSession.js';
import { RemoteSession } from './RemoteSession.js';

// M5-T06. The session is tested against a stand-in server that runs the real engine and speaks the real
// protocol over an in-memory transport pair, so the frames are the real ones and nothing else is mocked.

const CONFIG: BoardConfig = { width: 6, height: 6, mineCount: 5 };
const SEED = 11;

interface Rig {
  readonly session: RemoteSession;
  readonly server: FakeRaceServer;
  readonly clock: FakeClock;
  readonly events: SessionEvent[];
  readonly errors: { code: string; message: string }[];
}

/** A session that is listening, with the server's `welcome`, `lobby`, `countdown` and `started` already sent. */
function make(options: Partial<FakeServerOptions> = {}, begin = true): Rig {
  const [clientEnd, serverEnd] = InMemoryTransport.pair();
  const clock = new FakeClock(); // now = 1000
  const server = new FakeRaceServer(serverEnd, { config: CONFIG, seed: SEED, ...options });
  const session = new RemoteSession(clientEnd, clock);
  const events: SessionEvent[] = [];
  const errors: { code: string; message: string }[] = [];
  session.subscribe((event) => events.push(event));
  session.onError((error) => errors.push(error));
  session.start();
  if (begin) {
    server.welcome();
    server.lobby();
    server.countdown();
    clock.advance(100); // the clock of the client at the moment `started` arrives: 1100
    server.start();
  }
  return { session, server, clock, events, errors };
}

const { safe, mines } = boardFacts(CONFIG, SEED);

/** A safe cell that the opening has not revealed, so a reveal on it really does something. */
const INITIAL = createGame(CONFIG, SEED).view();
const FIRST = safe.find((index) => INITIAL.cells[index]?.state === 'hidden') as number;

/** The commands that win the board: every safe cell, in index order. */
const WIN = safe.map((index) => ({ type: 'reveal' as const, index }));

describe('RemoteSession: before the match starts', () => {
  it('has no view before `started`, as LocalSession has none before start()', () => {
    const rig = make({}, false);
    expect(() => rig.session.view()).toThrow(/before/);
    expect(rig.session.elapsedMs()).toBe(0);
    expect(rig.session.result()).toBeUndefined();
    expect(rig.session.isStuck()).toBe(false);
    expect(rig.session.replayLog()).toBeUndefined();
  });

  it('ignores dispatch before `started`: nothing is sent', () => {
    const rig = make({}, false);
    rig.session.dispatch({ type: 'reveal', index: 0 });
    rig.server.welcome();
    rig.server.countdown();
    expect(rig.server.received).toEqual([]);
  });

  it('shows the board of `started` and nothing about mines', () => {
    const rig = make();
    const view = rig.session.view();
    expect(view.status).toBe('ready');
    expect(view.width).toBe(6);
    expect(view.revealedCount).toBeGreaterThan(0);
    expect(view).not.toHaveProperty('exposedMines');
    expect(view).not.toHaveProperty('explodedMine');
  });

  it('keeps frames that arrived before start() and handles them in order', () => {
    const [clientEnd, serverEnd] = InMemoryTransport.pair();
    const server = new FakeRaceServer(serverEnd, { config: CONFIG, seed: SEED });
    server.welcome();
    server.start();
    const session = new RemoteSession(clientEnd, new FakeClock());
    expect(() => session.view()).toThrow();
    session.start();
    expect(session.view().width).toBe(6);
  });

  it('start() twice, or after dispose(), does nothing', () => {
    const rig = make();
    rig.session.start();
    rig.session.dispose();
    rig.session.start();
    expect(rig.server.transport.isOpen).toBe(false);
  });

  it('is finished at once when the opening clears the board', () => {
    const tiny: BoardConfig = { width: 1, height: 1, mineCount: 0 };
    const rig = make({ config: tiny, seed: 1 });
    expect(rig.session.view().status).toBe('won');
    rig.session.dispatch({ type: 'reveal', index: 0 });
    expect(rig.server.received).toEqual([]);
    expect(rig.session.elapsedMs()).toBe(0);
  });
});

describe('RemoteSession: playing', () => {
  it('numbers commands from 1 and sends them as `cmd` frames', () => {
    const rig = make({ hold: true });
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    rig.session.dispatch({ type: 'chord', index: 0 });
    expect(rig.server.received).toEqual([
      { type: 'cmd', seq: 1, action: { type: 'reveal', index: FIRST } },
      { type: 'cmd', seq: 2, action: { type: 'chord', index: 0 } },
    ]);
  });

  it('pipelines: five dispatches go out before any acknowledgement and are applied in order', () => {
    const rig = make({ hold: true });
    const five = WIN.slice(0, 5);
    for (const action of five) rig.session.dispatch(action);
    expect(rig.server.received.map((m) => (m.type === 'cmd' ? m.seq : -1))).toEqual([
      1, 2, 3, 4, 5,
    ]);
    // Nothing has been answered yet, so nothing has changed on the board.
    expect(rig.events).toEqual([]);

    rig.server.flush();
    const local = new LocalSession(CONFIG, SEED, new FakeClock());
    const expected: SessionEvent[] = [];
    local.start();
    local.subscribe((event) => expected.push(event));
    for (const action of five) local.dispatch(action);
    expect(rig.events).toEqual(expected);
    expect(rig.session.view()).toEqual(local.view());
  });

  it('plays a whole game to the same final view as LocalSession on the same seed', () => {
    const rig = make({ autoResult: true });
    const local = new LocalSession(CONFIG, SEED, new FakeClock());
    local.start();
    for (const action of WIN) {
      rig.session.dispatch(action);
      local.dispatch(action);
    }
    expect(local.view().status).toBe('won');
    expect(rig.session.view().status).toBe('won');
    // After `result` the remote view is the server's finished view, layout included.
    expect(rig.session.view()).toEqual(local.view());
    expect(rig.session.view().exposedMines).toEqual(mines);
  });

  it('keeps a view without any layout until the match result arrives', () => {
    const rig = make();
    for (const action of WIN) rig.session.dispatch(action);
    expect(rig.session.view().status).toBe('won');
    expect(rig.session.view()).not.toHaveProperty('exposedMines');
    expect(rig.session.result()).toBeUndefined();
    rig.server.finish();
    expect(rig.session.view().exposedMines).toEqual(mines);
    expect(rig.session.result()?.outcome).toBe('won');
  });

  it('ignores a duplicate or old `delta` and a `delta` for a command that was never sent', () => {
    const rig = make();
    const target = FIRST;
    rig.session.dispatch({ type: 'reveal', index: target });
    const after = rig.session.view();
    const seen = rig.events.length;
    const replayed: ServerMessage = {
      type: 'delta',
      ackSeq: 1,
      events: [{ type: 'cellsRevealed', cells: [{ index: 35, value: 3 }] }],
      tMs: 5,
    };
    rig.server.send(replayed);
    rig.server.send({ ...replayed, ackSeq: 0 });
    rig.server.send({ ...replayed, ackSeq: 9 });
    expect(rig.events.length).toBe(seen);
    expect(rig.session.view()).toBe(after);
  });

  it('ignores a repeated acknowledgement from the server', () => {
    const rig = make({ hold: true });
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    rig.session.dispatch(WIN[1] as { type: 'reveal'; index: number });
    rig.server.flush();
    const view = rig.session.view();
    const seen = rig.events.length;
    rig.server.send({ type: 'delta', ackSeq: 2, events: [], tMs: 20 });
    expect(rig.session.view()).toBe(view);
    expect(rig.events).toHaveLength(seen);
  });

  it('throws the engine-style RangeError for an index outside the board, and stays usable', () => {
    const rig = make();
    expect(() => rig.session.dispatch({ type: 'reveal', index: 36 })).toThrow(RangeError);
    expect(() => rig.session.dispatch({ type: 'reveal', index: -1 })).toThrow(RangeError);
    expect(() => rig.session.dispatch({ type: 'reveal', index: 1.5 })).toThrow(RangeError);
    expect(rig.server.received).toEqual([]);
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    expect(rig.server.received).toHaveLength(1);
  });

  it('shows a flag at once and announces it once; the server confirms it silently', () => {
    const rig = make({ hold: true });
    const hidden = rig.session.view().cells.findIndex((c) => c.state === 'hidden');
    rig.session.dispatch({ type: 'flag', index: hidden });
    expect(rig.session.view().cells[hidden]).toEqual({ state: 'flagged' });
    expect(rig.events).toEqual([{ type: 'flagToggled', index: hidden, flagged: true }]);
    rig.server.flush();
    expect(rig.events).toHaveLength(1);
    expect(rig.session.view().cells[hidden]).toEqual({ state: 'flagged' });
    expect(rig.session.view().flagCount).toBe(1);
  });

  it('shows the flag once when the server answers inside the send itself (a transport that is synchronous)', () => {
    const rig = make();
    const hidden = rig.session.view().cells.findIndex((c) => c.state === 'hidden');
    rig.session.dispatch({ type: 'flag', index: hidden });
    expect(rig.events).toEqual([{ type: 'flagToggled', index: hidden, flagged: true }]);
    expect(rig.session.view().cells[hidden]).toEqual({ state: 'flagged' });
    expect(rig.session.view().flagCount).toBe(1);
    rig.session.dispatch({ type: 'flag', index: hidden });
    expect(rig.session.view().cells[hidden]).toEqual({ state: 'hidden' });
    expect(rig.events.at(-1)).toEqual({ type: 'flagToggled', index: hidden, flagged: false });
  });

  it('takes a flag back when an earlier pipelined reveal opened the cell', () => {
    const rig = make({ hold: true });
    const target = FIRST;
    rig.session.dispatch({ type: 'reveal', index: target });
    rig.session.dispatch({ type: 'flag', index: target });
    rig.server.flush();
    expect(rig.session.view().cells[target]?.state).toBe('revealed');
    expect(rig.session.view().flagCount).toBe(0);
    expect(rig.session.view()).toEqual(liveViewOf(rig.server.game.view()));
  });

  it('a throwing subscriber does not lose the command or stop the others; the failure goes to onError', () => {
    const rig = make();
    const other = vi.fn();
    rig.session.subscribe(() => {
      throw new Error('listener failed');
    });
    rig.session.subscribe(other);
    expect(() => rig.session.dispatch({ type: 'reveal', index: FIRST })).not.toThrow();
    expect(other).toHaveBeenCalled();
    expect(rig.server.received).toHaveLength(1);
    expect(rig.errors.map((e) => e.code)).toContain('listener-failed');
  });

  it('unsubscribes, and a disposed session registers nothing', () => {
    const rig = make();
    const listener = vi.fn();
    const stop = rig.session.subscribe(listener);
    stop();
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    expect(listener).not.toHaveBeenCalled();
    rig.session.dispose();
    const late = vi.fn();
    rig.session.subscribe(late)();
    expect(late).not.toHaveBeenCalled();
  });
});

describe('RemoteSession: the end of the player\u2019s own game', () => {
  it('a loss arrives without a mine index and without any layout', () => {
    const rig = make();
    rig.session.dispatch({ type: 'reveal', index: mines[0] as number });
    expect(rig.events.at(-1)).toEqual({ type: 'gameLost', t: 0 });
    expect(rig.events.at(-1)).not.toHaveProperty('mineIndex');
    const view = rig.session.view();
    expect(view.status).toBe('lost');
    expect(view).not.toHaveProperty('exposedMines');
    expect(view).not.toHaveProperty('explodedMine');
    expect(rig.session.result()).toBeUndefined();
  });

  it('ignores later dispatches once the game is over', () => {
    const rig = make();
    rig.session.dispatch({ type: 'reveal', index: mines[0] as number });
    const sent = rig.server.received.length;
    rig.session.dispatch({ type: 'reveal', index: 0 });
    rig.session.dispatch({ type: 'reveal', index: 999 });
    expect(rig.server.received).toHaveLength(sent);
  });

  it('then gets the layout and the exploded mine unchanged from `result`', () => {
    const rig = make({ autoResult: true });
    rig.session.dispatch({ type: 'reveal', index: mines[0] as number });
    const view = rig.session.view();
    expect(view.status).toBe('lost');
    expect(view.exposedMines).toEqual(mines);
    expect(view.explodedMine).toBe(mines[0]);
    expect(rig.session.result()?.outcome).toBe('lost');
  });
});

describe('RemoteSession: the result of the match', () => {
  it('builds a GameResult for the player who won, the way LocalSession does', () => {
    const rig = make({ autoResult: true });
    const local = new LocalSession(CONFIG, SEED, new FakeClock());
    local.start();
    for (const action of WIN) {
      rig.session.dispatch(action);
      local.dispatch(action);
    }
    const remote = rig.session.result();
    const expected = local.result();
    expect(remote).toBeDefined();
    expect(remote?.outcome).toBe('won');
    expect(remote?.safeCellsRevealed).toBe(expected?.safeCellsRevealed);
    expect(remote?.totalSafeCells).toBe(expected?.totalSafeCells);
    expect(remote?.effectiveCommands).toBe(expected?.effectiveCommands);
    expect(remote?.threeBV).toBe(expected?.threeBV);
    // `t` is the server's, not the client's, so the time is what the server stamped on the last command.
    expect(remote?.timeMs).toBe(rig.server.game.result()?.timeMs);
    const ms = remote?.timeMs ?? 0;
    expect(remote?.threeBVPerSecond).toBe(ms === 0 ? 0 : ((remote?.threeBV ?? 0) * 1000) / ms);
  });

  it('exposes the whole match result and the player\u2019s index to the code around the session', () => {
    const rig = make({ autoResult: true });
    const ended = vi.fn();
    rig.session.onMatchEnd(ended);
    expect(rig.session.matchResult()).toBeUndefined();
    for (const action of WIN) rig.session.dispatch(action);
    const match = rig.session.matchResult();
    expect(match?.outcome).toEqual({ winnerIndex: 0, reason: 'faster' });
    expect(match?.results).toHaveLength(1);
    expect(match?.you).toBe(0);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('a player who was cut off has no GameResult but does get the match result and the layout', () => {
    const rig = make();
    rig.server.lobby(['p2', 'p1']); // this player joined second
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    const ended = vi.fn();
    rig.session.onMatchEnd(ended);
    rig.clock.advance(500);
    const view = rig.server.game.view();
    rig.server.send({
      type: 'result',
      outcome: { winnerIndex: 0, reason: 'opponent-dnf' },
      results: [
        { outcome: 'won', timeMs: 900, safeCellsRevealed: 31, threeBV: 7 },
        { outcome: 'lost', timeMs: null, safeCellsRevealed: view.revealedCount, threeBV: 7 },
      ],
      view: { ...view, exposedMines: [...mines] },
    });
    expect(rig.session.view().status).toBe('playing');
    expect(rig.session.view().exposedMines).toEqual(mines);
    expect(rig.session.view()).not.toHaveProperty('explodedMine');
    expect(rig.session.result()).toBeUndefined();
    const match = rig.session.matchResult();
    expect(match?.you).toBe(1);
    expect(match?.outcome.winnerIndex).toBe(0);
    expect(ended).toHaveBeenCalledTimes(1);
    // The match is over: nothing more is sent, and the clock stops.
    const sent = rig.server.received.length;
    rig.session.dispatch({ type: 'reveal', index: WIN[1]?.index as number });
    expect(rig.server.received).toHaveLength(sent);
    const frozen = rig.session.elapsedMs();
    rig.clock.advance(1000);
    expect(rig.session.elapsedMs()).toBe(frozen);
  });

  it('ignores a second `result`', () => {
    const rig = make({ autoResult: true });
    const ended = vi.fn();
    rig.session.onMatchEnd(ended);
    for (const action of WIN) rig.session.dispatch(action);
    rig.server.finish();
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

describe('RemoteSession: time', () => {
  it('estimates the server clock from `welcome` and counts from the start signal', () => {
    // welcome: server 5000 when the client clock reads 1000, so the client is 4000 behind the server.
    const rig = make({ serverTimeMs: 5000, startedAtServerMs: 5100 });
    // The clock now reads 1100: the server reads 5100, which is the start signal.
    expect(rig.session.elapsedMs()).toBe(0);
    rig.clock.advance(250);
    expect(rig.session.elapsedMs()).toBe(250);
  });

  it('never gives a negative time, also before the start signal has been reached', () => {
    const rig = make({ serverTimeMs: 5000, startedAtServerMs: 5600 });
    expect(rig.session.elapsedMs()).toBe(0);
  });

  it('falls back to the start signal when no `welcome` was seen', () => {
    const [clientEnd, serverEnd] = InMemoryTransport.pair();
    const clock = new FakeClock();
    const server = new FakeRaceServer(serverEnd, { config: CONFIG, seed: SEED });
    const session = new RemoteSession(clientEnd, clock);
    session.start();
    server.start();
    clock.advance(40);
    expect(session.elapsedMs()).toBe(40);
  });

  it('stops at the server time of the move that ended the player\u2019s game', () => {
    const rig = make({ serverTimeMs: 5000, startedAtServerMs: 5100 });
    rig.server.serverT = 777;
    rig.session.dispatch({ type: 'reveal', index: mines[0] as number });
    rig.clock.advance(5000);
    expect(rig.session.elapsedMs()).toBe(777);
  });
});

describe('RemoteSession: errors', () => {
  it('reports an `error` frame to onError', () => {
    const rig = make();
    rig.server.send({
      type: 'error',
      code: 'illegal-state',
      message: 'That is not allowed right now.',
    });
    expect(rig.errors).toEqual([
      { code: 'illegal-state', message: 'That is not allowed right now.' },
    ]);
  });

  it('stops sending after a sequence or command error, because later commands would be refused', () => {
    const rig = make();
    rig.server.send({
      type: 'error',
      code: 'bad-sequence',
      message: 'That command is out of order.',
    });
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    expect(rig.server.received).toEqual([]);
    expect(rig.errors).toHaveLength(1);
    const again = make();
    again.server.send({
      type: 'error',
      code: 'bad-command',
      message: 'That command is not valid.',
    });
    again.session.dispatch({ type: 'reveal', index: FIRST });
    expect(again.server.received).toEqual([]);
  });

  it('marks the game as stuck when the server says the run is over and the game is not', () => {
    const rig = make();
    expect(rig.session.isStuck()).toBe(false);
    rig.server.send({ type: 'error', code: 'run-over', message: 'Your run is over.' });
    expect(rig.session.isStuck()).toBe(true);
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    expect(rig.server.received).toEqual([]);
  });

  it('a `run-over` after the player\u2019s own game ended is not a stuck game', () => {
    const rig = make();
    rig.session.dispatch({ type: 'reveal', index: mines[0] as number });
    rig.server.send({ type: 'error', code: 'run-over', message: 'Your run is over.' });
    expect(rig.session.isStuck()).toBe(false);
  });

  it('reports a frame it cannot read and goes on', () => {
    const rig = make();
    rig.server.transport.send('not json');
    rig.server.transport.send(JSON.stringify({ type: 'delta', ackSeq: 'x' }));
    rig.server.transport.send(encodeMessage({ type: 'opponentProgress', revealed: 3 }));
    expect(rig.errors.map((e) => e.code)).toEqual(['invalid-json', 'schema']);
    expect(rig.session.opponentRevealed()).toBe(3);
  });

  it('reports a closed connection once, and not after dispose()', () => {
    const rig = make();
    rig.server.transport.close(1006);
    expect(rig.errors.map((e) => e.code)).toEqual(['connection-closed']);
    const quiet = make();
    quiet.session.dispose();
    expect(quiet.errors).toEqual([]);
  });

  it('a throwing error listener does not break the session', () => {
    const rig = make();
    rig.session.onError(() => {
      throw new Error('listener failed');
    });
    expect(() =>
      rig.server.send({ type: 'error', code: 'illegal-state', message: 'No.' }),
    ).not.toThrow();
  });
});

describe('RemoteSession: what the code around it may see', () => {
  it('passes every server message to the tap, in order, before the session handles it', () => {
    const rig = make({}, false);
    const seen: string[] = [];
    rig.session.onServerMessage((message) => seen.push(message.type));
    rig.server.welcome();
    rig.server.lobby();
    rig.server.countdown();
    rig.server.start();
    expect(seen).toEqual(['welcome', 'lobby', 'countdown', 'started']);
    const stop = rig.session.onServerMessage(() => seen.push('again'));
    stop();
    rig.server.send({ type: 'opponentProgress', revealed: 4 });
    expect(seen.at(-1)).toBe('opponentProgress');
    expect(rig.session.opponentRevealed()).toBe(4);
  });

  it('never hands out a replay log, because the seed is never sent to the client (D-14)', () => {
    const rig = make({ autoResult: true });
    for (const action of WIN) rig.session.dispatch(action);
    expect(rig.session.replayLog()).toBeUndefined();
  });
});

describe('RemoteSession: the command limit', () => {
  it('is stuck after the server has accepted MAX_REPLAY_COMMANDS commands without the game ending', () => {
    const rig = make();
    const hidden = rig.session.view().cells.findIndex((c) => c.state === 'hidden');
    for (let i = 0; i < MAX_REPLAY_COMMANDS - 1; i += 1) {
      rig.session.dispatch({ type: 'flag', index: hidden });
    }
    expect(rig.session.isStuck()).toBe(false);
    rig.session.dispatch({ type: 'flag', index: hidden });
    expect(rig.session.isStuck()).toBe(true);
    const sent = rig.server.received.length;
    rig.session.dispatch({ type: 'flag', index: hidden });
    expect(rig.server.received).toHaveLength(sent);
  }, 120_000);
});

describe('RemoteSession: dispose', () => {
  it('closes the transport, drops the listeners and freezes the clock', () => {
    const rig = make();
    const before = rig.session.view();
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    rig.session.dispose();
    expect(rig.server.transport.isOpen).toBe(false);
    const seen = rig.events.length;
    const frozen = rig.session.elapsedMs();
    rig.clock.advance(900);
    expect(rig.session.elapsedMs()).toBe(frozen);
    expect(rig.events.length).toBe(seen);
    expect(() => rig.session.view()).not.toThrow();
    expect(rig.session.view()).not.toBe(before);
    rig.session.dispose();
  });

  it('ignores dispatch and server frames afterwards', () => {
    const rig = make();
    rig.session.dispose();
    rig.session.dispatch({ type: 'reveal', index: 0 });
    expect(rig.server.received).toEqual([]);
  });
});

describe('RemoteSession: round trip (M5-T08)', () => {
  it('has no samples and no summary before any command is acknowledged', () => {
    const rig = make({ hold: true });
    expect(rig.session.roundTripSamplesMs()).toEqual([]);
    expect(rig.session.roundTrip()).toBeUndefined();
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    expect(rig.session.roundTrip()).toBeUndefined();
  });

  it('measures from the dispatch of a command to the delta that acknowledges it', () => {
    const rig = make({ hold: true });
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    rig.clock.advance(12);
    rig.server.flush();
    expect(rig.session.roundTripSamplesMs()).toEqual([12]);
    expect(rig.session.roundTrip()).toEqual({ count: 1, p50Ms: 12, p95Ms: 12, maxMs: 12 });
  });

  it('measures each pipelined command from its own dispatch', () => {
    const rig = make({ hold: true });
    for (const action of WIN.slice(0, 3)) {
      rig.session.dispatch(action);
      rig.clock.advance(10);
    }
    rig.clock.advance(5);
    rig.server.flush();
    // Sent at 0, 10 and 20 ms after the first; all answered at 35.
    expect(rig.session.roundTripSamplesMs()).toEqual([35, 25, 15]);
    expect(rig.session.roundTrip()).toMatchObject({ count: 3, p50Ms: 25, maxMs: 35 });
  });

  it('measures a flag as well, because it is a command that the server answers', () => {
    const rig = make({ hold: true });
    rig.session.dispatch({ type: 'flag', index: FIRST });
    rig.clock.advance(4);
    rig.server.flush();
    expect(rig.session.roundTripSamplesMs()).toEqual([4]);
  });

  it('counts a command whose answer arrives inside send() as 0 ms, not as nothing', () => {
    const rig = make();
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    expect(rig.session.roundTripSamplesMs()).toEqual([0]);
  });

  it('does not count a duplicate or repeated acknowledgement a second time', () => {
    const rig = make({ hold: true });
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    rig.clock.advance(8);
    rig.server.flush();
    rig.clock.advance(50);
    rig.server.send({ type: 'delta', ackSeq: 1, events: [], tMs: 0 });
    expect(rig.session.roundTripSamplesMs()).toEqual([8]);
  });

  it('does not count an acknowledgement of a command that was never sent', () => {
    const rig = make({ hold: true });
    rig.server.send({ type: 'delta', ackSeq: 3, events: [], tMs: 0 });
    expect(rig.session.roundTripSamplesMs()).toEqual([]);
  });

  it('hands out a copy of the samples', () => {
    const rig = make();
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    const samples = rig.session.roundTripSamplesMs() as number[];
    samples.push(999);
    expect(rig.session.roundTripSamplesMs()).toEqual([0]);
  });

  it('keeps what it measured after the match ends and after dispose', () => {
    const rig = make({ hold: true });
    rig.session.dispatch({ type: 'reveal', index: FIRST });
    rig.clock.advance(6);
    rig.server.flush();
    rig.session.dispose();
    expect(rig.session.roundTrip()?.count).toBe(1);
  });
});
