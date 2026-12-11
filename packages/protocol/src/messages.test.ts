import { describe, expect, it } from 'vitest';
import {
  ClientMessageSchema,
  ProtocolError,
  ServerMessageSchema,
  decodeMessage,
  encodeMessage,
} from './index.js';
import type { ClientMessage, ServerMessage } from './index.js';
import {
  CONFIG,
  clientSamples,
  copy,
  cutOffView,
  liveView,
  lostView,
  sampleBoard,
  serverSamples,
  wonGame,
} from '../test/support.js';

/** Edits a deep copy of a sample and returns it. */
function edited(sample: unknown, edit: (value: Record<string, unknown>) => void): unknown {
  const value = copy(sample) as Record<string, unknown>;
  edit(value);
  return value;
}

const rejects = (schema: typeof ServerMessageSchema | typeof ClientMessageSchema, value: unknown) =>
  expect(decodeMessage(JSON.stringify(value), schema)).toBeInstanceOf(ProtocolError);

describe('every message type round-trips', () => {
  for (const [name, sample] of Object.entries(clientSamples())) {
    it(`client ${name}`, () => {
      const frame = encodeMessage(sample as ClientMessage);
      expect(decodeMessage(frame, ClientMessageSchema)).toEqual(sample);
    });
  }
  for (const [name, sample] of Object.entries(serverSamples())) {
    it(`server ${name}`, () => {
      const frame = encodeMessage(sample as ServerMessage);
      expect(decodeMessage(frame, ServerMessageSchema)).toEqual(sample);
    });
  }

  it('a finished view with exposedMines and explodedMine travels in result', () => {
    const view = lostView();
    expect(view.exposedMines).toBeDefined();
    expect(view.explodedMine).toBeDefined();
    const message = copy(serverSamples()['result']) as Record<string, unknown>;
    message['view'] = view;
    const decoded = decodeMessage(encodeMessage(message as ServerMessage), ServerMessageSchema);
    expect(decoded).toEqual(message);
  });

  it('a won view, and the view of a player cut off by the other one winning, travel in result', () => {
    for (const view of [wonGame().view, cutOffView()]) {
      const message = { ...(serverSamples()['result'] as object), view };
      expect(decodeMessage(JSON.stringify(message), ServerMessageSchema)).toEqual(message);
    }
  });

  it('a result with one player (a solo mode) and a draw is accepted', () => {
    const message = edited(serverSamples()['result'], (m) => {
      m['results'] = [{ outcome: 'won', timeMs: 5, safeCellsRevealed: 71, threeBV: 30 }];
      m['outcome'] = { winnerIndex: null, reason: 'tie' };
    });
    expect(decodeMessage(JSON.stringify(message), ServerMessageSchema)).toEqual(message);
  });
});

describe('the delta cannot carry a mine position (D-14, ADR-010, ADR-018)', () => {
  const delta = serverSamples()['delta'];
  it('rejects explodedMine, exposedMines and mineIndex anywhere in it', () => {
    rejects(
      ServerMessageSchema,
      edited(delta, (m) => (m['explodedMine'] = 5)),
    );
    rejects(
      ServerMessageSchema,
      edited(delta, (m) => (m['exposedMines'] = [1, 2])),
    );
    rejects(
      ServerMessageSchema,
      edited(delta, (m) => (m['events'] = [{ type: 'gameLost', t: 1, mineIndex: 9 }])),
    );
    rejects(
      ServerMessageSchema,
      edited(delta, (m) => (m['events'] = [{ type: 'gameLost', t: 1, explodedMine: 9 }])),
    );
  });
  it('rejects a delta that carries a view or a result record', () => {
    rejects(
      ServerMessageSchema,
      edited(delta, (m) => (m['view'] = lostView())),
    );
    rejects(
      ServerMessageSchema,
      edited(delta, (m) => (m['threeBV'] = 3)),
    );
  });
  it('keeps the loss notice but has no field for the mine', () => {
    const decoded = decodeMessage(
      JSON.stringify(edited(delta, (m) => (m['events'] = [{ type: 'gameLost', t: 7 }]))),
      ServerMessageSchema,
    );
    expect(decoded).toMatchObject({ events: [{ type: 'gameLost', t: 7 }] });
  });
});

describe('exposedMines and explodedMine appear only where the layout may be released', () => {
  it('a started view has neither, at any status', () => {
    const started = serverSamples()['started'];
    rejects(
      ServerMessageSchema,
      edited(started, (m) => ((m['view'] as object) = lostView())),
    );
    rejects(
      ServerMessageSchema,
      edited(started, (m) => ((m['view'] as Record<string, unknown>)['exposedMines'] = [1])),
    );
    rejects(
      ServerMessageSchema,
      edited(started, (m) => ((m['view'] as Record<string, unknown>)['explodedMine'] = 1)),
    );
  });

  it('a started view that does not match its config is rejected', () => {
    rejects(
      ServerMessageSchema,
      edited(
        serverSamples()['started'],
        (m) => ((m['config'] as Record<string, number>)['width'] = 10),
      ),
    );
  });

  const result = serverSamples()['result'];
  const viewOf = (m: Record<string, unknown>) => m['view'] as Record<string, unknown>;

  it('explodedMine needs status lost, a listed mine and exposedMines', () => {
    const { mines } = sampleBoard();
    const mine = mines[0] ?? 0;
    rejects(
      ServerMessageSchema,
      edited(result, (m) => (viewOf(m)['status'] = 'playing')),
    );
    rejects(
      ServerMessageSchema,
      edited(result, (m) => delete viewOf(m)['exposedMines']),
    );
    const other = Array.from({ length: CONFIG.width * CONFIG.height }, (_, i) => i).find(
      (i) => !mines.includes(i),
    );
    rejects(
      ServerMessageSchema,
      edited(result, (m) => (viewOf(m)['explodedMine'] = other)),
    );
    expect(mine).toBeGreaterThanOrEqual(0);
  });

  it('exposedMines must be ascending, distinct and inside the board', () => {
    // No explodedMine here, so each failure below is about exposedMines alone.
    const withMines = (mines: number[]) =>
      edited(result, (m) => {
        delete viewOf(m)['explodedMine'];
        viewOf(m)['exposedMines'] = mines;
      });
    expect(
      decodeMessage(JSON.stringify(withMines([3, 5, 9])), ServerMessageSchema),
    ).not.toBeInstanceOf(ProtocolError);
    rejects(ServerMessageSchema, withMines([5, 5]));
    rejects(ServerMessageSchema, withMines([9, 3]));
    rejects(ServerMessageSchema, withMines([81]));
    rejects(
      ServerMessageSchema,
      edited(result, (m) => (viewOf(m)['explodedMine'] = 81)),
    );
  });

  it('a view whose cells do not fill the board is rejected', () => {
    rejects(
      ServerMessageSchema,
      edited(
        result,
        (m) => ((viewOf(m)['cells'] as unknown[]) = (viewOf(m)['cells'] as unknown[]).slice(1)),
      ),
    );
  });

  it('a live view of an ended game may be sent, without a layout', () => {
    const view = { ...wonGame().view } as Record<string, unknown>;
    delete view['exposedMines'];
    const message = edited(serverSamples()['started'], (m) => (m['view'] = view));
    expect(decodeMessage(JSON.stringify(message), ServerMessageSchema)).toEqual(message);
    expect(liveView().exposedMines).toBeUndefined();
  });
});

describe('strictness', () => {
  it('rejects unknown keys on every message', () => {
    for (const sample of Object.values(clientSamples())) {
      rejects(
        ClientMessageSchema,
        edited(sample, (m) => (m['extra'] = 1)),
      );
    }
    for (const sample of Object.values(serverSamples())) {
      rejects(
        ServerMessageSchema,
        edited(sample, (m) => (m['extra'] = 1)),
      );
    }
  });

  it('a result record carries only the four fields: no threeBVPerSecond', () => {
    rejects(
      ServerMessageSchema,
      edited(serverSamples()['result'], (m) => {
        ((m['results'] as Record<string, unknown>[])[0] as Record<string, unknown>)[
          'threeBVPerSecond'
        ] = 1;
      }),
    );
  });

  it('a result whose winner is not one of the results is rejected', () => {
    const oneResult = (winnerIndex: number | null) =>
      edited(serverSamples()['result'], (m) => {
        m['results'] = [{ outcome: 'won', timeMs: 5, safeCellsRevealed: 71, threeBV: 30 }];
        m['outcome'] = { winnerIndex, reason: 'faster' };
      });
    rejects(ServerMessageSchema, oneResult(1));
    expect(decodeMessage(JSON.stringify(oneResult(0)), ServerMessageSchema)).not.toBeInstanceOf(
      ProtocolError,
    );
    rejects(
      ServerMessageSchema,
      edited(
        serverSamples()['result'],
        (m) => (m['outcome'] = { winnerIndex: 2, reason: 'faster' }),
      ),
    );
  });

  it('a client type is not accepted as a server type and the reverse', () => {
    for (const sample of Object.values(clientSamples())) rejects(ServerMessageSchema, sample);
    for (const sample of Object.values(serverSamples())) rejects(ClientMessageSchema, sample);
  });

  it('encodeMessage refuses a message that breaks the schema, so the server cannot send a leak', () => {
    const leak = edited(serverSamples()['delta'], (m) => (m['explodedMine'] = 3));
    expect(() => encodeMessage(leak as ServerMessage)).toThrow(ProtocolError);
    expect(() => encodeMessage({ type: 'nope' } as unknown as ServerMessage)).toThrow(
      ProtocolError,
    );
  });

  it('encodeMessage refuses a client message that is too long for the 4 KB limit', () => {
    const big = { type: 'hello', protocol: 1, resumeToken: 'x'.repeat(5000) };
    expect(() => encodeMessage(big as ClientMessage)).toThrow(ProtocolError);
  });
});
