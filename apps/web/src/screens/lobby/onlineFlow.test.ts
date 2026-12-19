import type { ServerMessage } from '@minesweeper/protocol';
import { describe, expect, it } from 'vitest';
import type { RemoteMatchResult } from '../../session/RemoteSession.js';
import {
  INITIAL_ONLINE_STATE,
  onlineReducer,
  type OnlineAction,
  type OnlineState,
} from './onlineFlow.js';

// M5-T07. The phases of an online match as a pure reducer over what the server says. Frames that do not belong
// to the phase are ignored: a late or repeated frame can never move the screen backwards.

const config = { width: 9, height: 9, mineCount: 10 };
const server = (message: ServerMessage): OnlineAction => ({ type: 'server', message });
const welcome = server({ type: 'welcome', playerId: 'me', resumeToken: 't', serverTimeMs: 500 });
const lobby = (...ids: string[]): OnlineAction =>
  server({ type: 'lobby', code: 'ABC234', players: ids.map((id) => ({ id, ready: false })) });
const countdown = server({ type: 'countdown', startsAtServerMs: 9_000 });
const started = server({
  type: 'started',
  config,
  startedAtServerMs: 9_000,
  view: {
    width: 9,
    height: 9,
    status: 'ready',
    cells: Array.from({ length: 81 }, () => ({ state: 'hidden' as const })),
    revealedCount: 0,
    flagCount: 0,
    minesRemaining: 10,
  },
});
const match = {
  outcome: { winnerIndex: 0, reason: 'faster' },
  results: [],
  you: 0,
} as unknown as RemoteMatchResult;

const run = (...actions: OnlineAction[]): OnlineState =>
  actions.reduce(onlineReducer, INITIAL_ONLINE_STATE);

describe('onlineReducer', () => {
  it('starts by connecting', () => {
    expect(INITIAL_ONLINE_STATE.phase).toBe('connecting');
  });

  it('walks the happy path', () => {
    expect(run(welcome).phase).toBe('choose');
    expect(run(welcome).youId).toBe('me');
    const inLobby = run(welcome, lobby('me'));
    expect(inLobby.phase).toBe('lobby');
    expect(inLobby.code).toBe('ABC234');
    expect(inLobby.players).toEqual([{ id: 'me', ready: false }]);
    const counting = run(welcome, lobby('me', 'you'), countdown);
    expect(counting.phase).toBe('countdown');
    expect(counting.startsAtServerMs).toBe(9_000);
    const racing = run(welcome, lobby('me', 'you'), countdown, started);
    expect(racing.phase).toBe('racing');
    expect(racing.config).toEqual(config);
    const done = onlineReducer(racing, { type: 'matchEnd', match });
    expect(done.phase).toBe('finished');
    expect(done.match).toBe(match);
  });

  it('keeps the players up to date while in the lobby', () => {
    const state = run(welcome, lobby('me'), lobby('me', 'you'));
    expect(state.players.map((p) => p.id)).toEqual(['me', 'you']);
  });

  it('can start straight from the lobby when the countdown frame was not seen', () => {
    expect(run(welcome, lobby('me', 'you'), started).phase).toBe('racing');
  });

  it('ignores frames that do not belong to the phase', () => {
    expect(run(lobby('me')).phase).toBe('connecting');
    expect(run(countdown).phase).toBe('connecting');
    expect(run(welcome, countdown).phase).toBe('choose');
    expect(run(welcome, started).phase).toBe('choose');
    const racing = run(welcome, lobby('me', 'you'), started);
    expect(onlineReducer(racing, lobby('me', 'you')).phase).toBe('racing');
    expect(onlineReducer(racing, countdown).phase).toBe('racing');
    expect(onlineReducer(racing, welcome).phase).toBe('racing');
    expect(onlineReducer(racing, server({ type: 'opponentProgress', revealed: 4 })).phase).toBe(
      'racing',
    );
  });

  it('shows an error in the phase where it happened, and clears it when the match moves on', () => {
    const wrong = run(
      welcome,
      server({ type: 'error', code: 'unknown-code', message: 'No match has that code.' }),
    );
    expect(wrong.phase).toBe('choose');
    expect(wrong.notice).toEqual({ code: 'unknown-code', message: 'No match has that code.' });
    expect(onlineReducer(wrong, lobby('me')).notice).toBeNull();
    expect(onlineReducer(wrong, { type: 'dismissNotice' }).notice).toBeNull();
  });

  it('treats an error before the welcome as a failed connection', () => {
    const state = run({
      type: 'server',
      message: { type: 'error', code: 'protocol-mismatch', message: 'x' },
    });
    expect(state.phase).toBe('failed');
    expect(state.notice?.code).toBe('protocol-mismatch');
  });

  it('records a connection that could not be made', () => {
    const state = run({ type: 'connectFailed', message: 'could not connect to the server' });
    expect(state.phase).toBe('failed');
    expect(state.notice).toEqual({
      code: 'connect-failed',
      message: 'could not connect to the server',
    });
  });

  it('a closed connection ends the match screen, but never undoes a finished match or a failure', () => {
    const racing = run(welcome, lobby('me', 'you'), started);
    const closed = onlineReducer(racing, { type: 'closed' });
    expect(closed.phase).toBe('closed');
    expect(closed.notice?.code).toBe('connection-closed');
    const finished = onlineReducer(racing, { type: 'matchEnd', match });
    expect(onlineReducer(finished, { type: 'closed' }).phase).toBe('finished');
    const failed = run({ type: 'connectFailed', message: 'x' });
    expect(onlineReducer(failed, { type: 'closed' }).phase).toBe('failed');
  });

  it('a match result after the screen has given up is ignored', () => {
    const closed = onlineReducer(run(welcome), { type: 'closed' });
    expect(onlineReducer(closed, { type: 'matchEnd', match }).phase).toBe('closed');
  });

  it('connecting again starts from nothing', () => {
    const racing = run(welcome, lobby('me', 'you'), started);
    expect(onlineReducer(racing, { type: 'connecting' })).toEqual(INITIAL_ONLINE_STATE);
  });
});
