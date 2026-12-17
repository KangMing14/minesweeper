import { PRESETS } from '@minesweeper/engine';
import {
  ClientMessageSchema,
  PROTOCOL_VERSION,
  ProtocolError,
  decodeMessage,
} from '@minesweeper/protocol';
import { describe, expect, it } from 'vitest';
import { CODE, COUNTDOWN_MS, SEED, makeRig } from '../../test/raceKit.js';
import { openingCount } from '../../test/matchKit.js';
import { OneCellMode } from '../../test/raceKit.js';

describe('the handshake', () => {
  it('answers hello with welcome: an id, a token and the server time', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    const welcome = a.last('welcome');
    expect(welcome.playerId).toBe('P1');
    expect(welcome.resumeToken).toBe('token-1');
    expect(welcome.serverTimeMs).toBe(rig.time.now);
  });

  it('gives two connections two different ids and tokens', () => {
    const rig = makeRig();
    const a = rig.connect();
    const b = rig.connect();
    a.hello();
    b.hello();
    expect(a.last('welcome').playerId).not.toBe(b.last('welcome').playerId);
    expect(a.last('welcome').resumeToken).not.toBe(b.last('welcome').resumeToken);
  });

  it('refuses every other message before hello, and the connection survives', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    a.send({ type: 'join', code: CODE });
    a.send({ type: 'ready' });
    a.send({ type: 'cmd', seq: 1, action: { type: 'reveal', index: 0 } });
    expect(a.of('error').map((e) => e.code)).toEqual(Array<string>(4).fill('hello-required'));
    expect(a.isOpen).toBe(true);
    a.hello();
    expect(a.of('welcome')).toHaveLength(1);
  });

  it('refuses a second hello', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    a.hello();
    expect(a.of('welcome')).toHaveLength(1);
    expect(a.last('error').code).toBe('already-greeted');
    expect(a.isOpen).toBe(true);
  });

  it('closes the connection on another protocol version, after saying why', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.send({ type: 'hello', protocol: PROTOCOL_VERSION + 1 });
    expect(a.last('error').code).toBe('protocol-mismatch');
    expect(a.of('welcome')).toHaveLength(0);
    expect(a.isOpen).toBe(false);
    expect(a.closeCode).toBe(1008);
  });

  it('ignores a resume token in M5 and still makes a new player (resume is M6-T02)', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.send({ type: 'hello', protocol: PROTOCOL_VERSION, resumeToken: 'old' });
    expect(a.last('welcome').resumeToken).toBe('token-1');
  });
});

describe('frames that are not valid messages', () => {
  const cases: [string, string, string][] = [
    ['not JSON', 'not json', 'invalid-json'],
    ['an unknown type', JSON.stringify({ type: 'nope' }), 'unknown-type'],
    ['a server type from a client', JSON.stringify({ type: 'welcome' }), 'unknown-type'],
    ['a wrong field', JSON.stringify({ type: 'join', code: 5 }), 'schema'],
    ['an extra field', JSON.stringify({ type: 'ready', extra: 1 }), 'schema'],
    [
      'a frame over the limit',
      JSON.stringify({ type: 'join', code: 'x'.repeat(5000) }),
      'oversize',
    ],
  ];
  for (const [name, frame, code] of cases) {
    it(`answers ${name} with an error and keeps the connection`, () => {
      const rig = makeRig();
      const a = rig.connect();
      a.hello();
      a.sendRaw(frame);
      expect(a.last('error').code).toBe(code);
      expect(a.last('error').message.length).toBeLessThanOrEqual(500);
      const reason = decodeMessage(frame, ClientMessageSchema);
      expect(a.last('error').message).toBe(reason instanceof ProtocolError ? reason.reason : '');
      expect(a.isOpen).toBe(true);
      a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
      expect(a.of('lobby')).toHaveLength(1);
    });
  }

  it('does not repeat the frame in the error', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    a.sendRaw(
      JSON.stringify({ type: 'join', code: 'SECRET-CONTENT-12345', extra: 'SECRET-CONTENT-12345' }),
    );
    expect(a.frames.at(-1)).not.toContain('SECRET-CONTENT');
  });

  it('handles frames sent before the handshake is complete the same way', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.sendRaw('garbage');
    expect(a.last('error').code).toBe('invalid-json');
    expect(a.isOpen).toBe(true);
  });
});

describe('create, join and ready', () => {
  it('create makes a match, seats the creator and sends the lobby', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    expect(a.last('lobby')).toEqual({
      type: 'lobby',
      code: CODE,
      players: [{ id: 'P1', ready: false }],
    });
    expect(rig.manager.get(CODE)?.state).toBe('lobby');
  });

  it('join seats the second player and both hear the lobby', () => {
    const rig = makeRig();
    const { a, b } = rig.lobby();
    const expected = {
      type: 'lobby',
      code: CODE,
      players: [
        { id: 'P1', ready: false },
        { id: 'P2', ready: false },
      ],
    };
    expect(a.last('lobby')).toEqual(expected);
    expect(b.last('lobby')).toEqual(expected);
  });

  it('reads a join code in any case, without surrounding space', () => {
    const rig = makeRig();
    const a = rig.connect();
    const b = rig.connect();
    a.hello();
    b.hello();
    a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    b.send({ type: 'join', code: ` ${CODE.toLowerCase()} ` });
    expect(b.of('error')).toEqual([]);
    expect(b.last('lobby').players).toHaveLength(2);
  });

  it('shows ready flags to both players', () => {
    const rig = makeRig();
    const { a, b } = rig.lobby();
    a.send({ type: 'ready' });
    for (const c of [a, b]) {
      expect(c.last('lobby').players).toEqual([
        { id: 'P1', ready: true },
        { id: 'P2', ready: false },
      ]);
    }
  });

  it('both ready: both hear the countdown, with the same start signal', () => {
    const rig = makeRig();
    const { a, b } = rig.lobby();
    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    const at = rig.time.now + COUNTDOWN_MS;
    expect(a.last('countdown').startsAtServerMs).toBe(at);
    expect(b.last('countdown').startsAtServerMs).toBe(at);
  });

  it('starts each player on the same board, with only the opening and no mine data', () => {
    const rig = makeRig();
    const { a, b } = rig.race('beginner');
    for (const c of [a, b]) {
      const started = c.last('started');
      expect(started.config).toEqual(PRESETS.beginner);
      expect(started.startedAtServerMs).toBe(rig.time.now);
      expect(started.view.revealedCount).toBe(openingCount('beginner', SEED));
      expect(started.view.status).toBe('ready');
      expect(started.view).not.toHaveProperty('exposedMines');
      expect(started.view).not.toHaveProperty('explodedMine');
    }
    expect(a.last('started').view).toEqual(b.last('started').view);
  });

  it('answers a refused create or join with an error code and a fixed text', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    a.send({ type: 'create', modeId: 'time-attack', preset: 'beginner' });
    expect(a.last('error').code).toBe('unsupported-mode');
    a.send({ type: 'create', modeId: 'race', preset: 'constructor' });
    expect(a.last('error').code).toBe('unknown-preset');
    a.send({ type: 'join', code: 'NOPE22' });
    expect(a.last('error').code).toBe('unknown-code');
    expect(rig.manager.size).toBe(0);
    expect(a.isOpen).toBe(true);
  });

  it('refuses a third player', () => {
    const rig = makeRig();
    rig.lobby();
    const c = rig.connect();
    c.hello();
    c.send({ type: 'join', code: CODE });
    expect(c.last('error').code).toBe('match-full');
  });

  it('refuses create, join and ready from a player who is not in a match, or who already is', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    a.send({ type: 'ready' });
    expect(a.last('error').code).toBe('not-in-match');
    a.send({ type: 'cmd', seq: 1, action: { type: 'reveal', index: 0 } });
    expect(a.last('error').code).toBe('not-in-match');
    a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    expect(a.last('error').code).toBe('already-in-match');
    a.send({ type: 'join', code: CODE });
    expect(a.last('error').code).toBe('already-in-match');
    expect(rig.manager.size).toBe(1);
  });

  it('refuses ready during the countdown and after the start', () => {
    const rig = makeRig();
    const { a, b } = rig.lobby();
    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    a.send({ type: 'ready' });
    expect(a.last('error').code).toBe('illegal-state');
    rig.time.advance(COUNTDOWN_MS);
    b.send({ type: 'ready' });
    expect(b.last('error').code).toBe('illegal-state');
  });

  it('never sends a client the text of an internal error', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.hello();
    a.send({ type: 'join', code: 'NOPE22' });
    expect(a.last('error').message).toBe('No match has that code.');
  });
});

describe('a board that the opening clears', () => {
  it('sends started and then result at once, as a draw at t = 0', () => {
    const rig = makeRig({ createMode: () => new OneCellMode() });
    const { a, b } = rig.race();
    for (const c of [a, b]) {
      const types = c.messages.map((m) => m.type);
      expect(types.indexOf('started')).toBeGreaterThan(-1);
      expect(types.indexOf('result')).toBeGreaterThan(types.indexOf('started'));
      const result = c.last('result');
      expect(result.outcome).toEqual({ winnerIndex: null, reason: 'tie' });
      expect(result.results.map((r) => r.timeMs)).toEqual([0, 0]);
    }
  });
});
