import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ClientMessageSchema,
  MAX_CLIENT_FRAME_BYTES,
  MAX_SERVER_FRAME_BYTES,
  PROTOCOL_VERSION,
  ProtocolError,
  ServerMessageSchema,
  decodeMessage,
  encodeMessage,
} from './index.js';
import type { ClientMessage } from './index.js';
import { clientSamples, copy, serverSamples } from '../test/support.js';

const cmd = clientSamples()['cmd'] as ClientMessage;
const decode = (raw: string) => decodeMessage(raw, ClientMessageSchema);
const codeOf = (result: unknown) => (result instanceof ProtocolError ? result.code : 'ok');

describe('constants', () => {
  it('has protocol version 1 and a 4 KB client frame limit', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(MAX_CLIENT_FRAME_BYTES).toBe(4096);
    expect(MAX_SERVER_FRAME_BYTES).toBeGreaterThan(MAX_CLIENT_FRAME_BYTES);
  });
});

describe('decodeMessage rejects hostile input with a ProtocolError and never throws', () => {
  it('invalid JSON', () => {
    for (const raw of ['', '{', 'not json', '{"type":"ready"', "{'type':'ready'}", 'undefined']) {
      expect(codeOf(decode(raw))).toBe('invalid-json');
    }
  });

  it('a frame of 5 KB', () => {
    const raw = JSON.stringify({ type: 'hello', protocol: 1, resumeToken: 'x'.repeat(5 * 1024) });
    expect(raw.length).toBeGreaterThan(5 * 1024);
    expect(codeOf(decode(raw))).toBe('oversize');
  });

  it('counts bytes and not characters: 2,100 two-byte characters are 4,200 bytes', () => {
    const raw = JSON.stringify({ type: 'hello', protocol: 1, resumeToken: 'é'.repeat(2100) });
    expect(raw.length).toBeLessThan(MAX_CLIENT_FRAME_BYTES);
    expect(codeOf(decode(raw))).toBe('oversize');
  });

  it('counts astral characters as four bytes', () => {
    const raw = `"${'😀'.repeat(1100)}"`; // 4,400 bytes, 2,200 UTF-16 units
    expect(raw.length).toBeLessThan(MAX_CLIENT_FRAME_BYTES);
    expect(codeOf(decode(raw))).toBe('oversize');
  });

  it('accepts a frame exactly at the limit and refuses one byte more', () => {
    const base = JSON.stringify({ type: 'hello', protocol: 1, resumeToken: '' });
    const fill = (n: number) =>
      JSON.stringify({ type: 'hello', protocol: 1, resumeToken: 'x'.repeat(n) });
    expect(fill(10).length).toBe(base.length + 10);
    const atLimit = ' '.repeat(MAX_CLIENT_FRAME_BYTES - base.length) + base;
    expect(atLimit.length).toBe(MAX_CLIENT_FRAME_BYTES);
    expect(codeOf(decode(atLimit))).toBe('schema'); // empty token is refused, but it was read: not oversize
    expect(codeOf(decode(`${atLimit} `))).toBe('oversize');
  });

  it('a missing field', () => {
    for (const bad of [
      { type: 'cmd', action: { type: 'reveal', index: 1 } },
      { type: 'cmd', seq: 1 },
      { type: 'join' },
      { type: 'hello' },
    ]) {
      expect(codeOf(decode(JSON.stringify(bad)))).toBe('schema');
    }
  });

  it('a wrong type', () => {
    for (const bad of [
      { type: 'cmd', seq: '1', action: { type: 'reveal', index: 1 } },
      { type: 'cmd', seq: 1, action: 'reveal' },
      { type: 'join', code: 123 },
      { type: 'hello', protocol: '1' },
      { type: 'create', modeId: 'chess', preset: 'beginner' },
      { type: 'cmd', seq: 1, action: { type: 'dig', index: 1 } },
    ]) {
      expect(codeOf(decode(JSON.stringify(bad)))).toBe('schema');
    }
  });

  it('an unknown type, a missing type and a type that is not text', () => {
    expect(codeOf(decode('{"type":"teleport"}'))).toBe('unknown-type');
    expect(codeOf(decode('{"type":"welcome","playerId":"p"}'))).toBe('unknown-type'); // a server type, sent by a client
    expect(codeOf(decode('{}'))).toBe('schema');
    expect(codeOf(decode('{"type":5}'))).toBe('schema');
  });

  it('not an object at all', () => {
    for (const raw of ['null', '5', '"ready"', '[]', '[{"type":"ready"}]', 'true']) {
      expect(codeOf(decode(raw))).toBe('schema');
    }
  });

  it('a negative or fractional seq, and a non-integer or negative index', () => {
    const make = (seq: unknown, index: unknown) =>
      JSON.stringify({ type: 'cmd', seq, action: { type: 'reveal', index } });
    expect(codeOf(decode(make(-1, 3)))).toBe('schema');
    expect(codeOf(decode(make(1.5, 3)))).toBe('schema');
    expect(codeOf(decode(make(1, 2.5)))).toBe('schema');
    expect(codeOf(decode(make(1, -1)))).toBe('schema');
    expect(codeOf(decode(make(1, 1e300)))).toBe('schema');
    expect(codeOf(decode(make(1, null)))).toBe('schema');
    expect(codeOf(decode(make(Number.MAX_SAFE_INTEGER + 2, 3)))).toBe('schema');
    expect(codeOf(decode(make(0, 0)))).toBe('ok');
  });

  it('a __proto__ or constructor key is an unknown key, not a way to change an object', () => {
    expect(codeOf(decode('{"type":"ready","__proto__":{"admin":true}}'))).toBe('schema');
    expect(codeOf(decode('{"type":"ready","constructor":{"prototype":{}}}'))).toBe('schema');
    expect(({} as Record<string, unknown>)['admin']).toBeUndefined();
  });

  it('deep nesting does not throw', () => {
    expect(codeOf(decode(`${'['.repeat(2000)}${']'.repeat(2000)}`))).toBe('schema');
    expect(codeOf(decode('['.repeat(4000)))).toBe('invalid-json');
  });

  it('input that is not a string, from untyped code', () => {
    for (const raw of [undefined, null, 5, {}, new Uint8Array(3)]) {
      expect(codeOf(decodeMessage(raw as unknown as string, ClientMessageSchema))).toBe(
        'invalid-json',
      );
    }
  });

  it('the reason is short and holds no copy of a long hostile key', () => {
    const result = decode(JSON.stringify({ type: 'ready', ['k'.repeat(3000)]: 1 }));
    expect(result).toBeInstanceOf(ProtocolError);
    expect((result as ProtocolError).reason.length).toBeLessThanOrEqual(160);
    expect((result as ProtocolError).message).toBe((result as ProtocolError).reason);
  });
});

describe('decodeMessage on the server side of the wire', () => {
  it('allows a frame larger than 4 KB for a server message, up to its own limit', () => {
    // The biggest legal view: a 100 by 100 board, every cell hidden.
    const view = {
      width: 100,
      height: 100,
      status: 'playing',
      cells: Array.from({ length: 10_000 }, () => ({ state: 'hidden' })),
      revealedCount: 0,
      flagCount: 0,
      minesRemaining: 99,
    };
    const config = { width: 100, height: 100, mineCount: 99 };
    const frame = encodeMessage({ type: 'started', config, startedAtServerMs: 1, view } as never);
    expect(frame.length).toBeGreaterThan(100_000);
    expect(frame.length).toBeLessThan(MAX_SERVER_FRAME_BYTES);
    expect(codeOf(decodeMessage(frame, ServerMessageSchema))).toBe('ok');
    expect(codeOf(decodeMessage(frame, ServerMessageSchema, 1000))).toBe('oversize');
    expect(codeOf(decodeMessage(frame, ClientMessageSchema))).toBe('oversize');
  });

  it('reports unknown-type for a client type', () => {
    expect(codeOf(decodeMessage(encodeMessage(cmd), ServerMessageSchema))).toBe('unknown-type');
  });
});

describe('fuzz: random input never throws', () => {
  it('random strings', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 6000 }), (raw) => {
        const result = decode(raw);
        return result instanceof ProtocolError || typeof result === 'object';
      }),
      { numRuns: 2000 },
    );
  });

  it('random JSON values', () => {
    fc.assert(
      fc.property(fc.json({ maxDepth: 6 }), (raw) => {
        decodeMessage(raw, ClientMessageSchema);
        decodeMessage(raw, ServerMessageSchema);
        return true;
      }),
      { numRuns: 2000 },
    );
  });

  it('valid messages with one random edit: a decoded result is always valid, never a throw', () => {
    const samples = [...Object.values(clientSamples()), ...Object.values(serverSamples())];
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: samples.length - 1 }),
        fc.nat({ max: 400 }),
        fc.oneof(
          fc.constant(null),
          fc.integer(),
          fc.double(),
          fc.string(),
          fc.boolean(),
          fc.constant([]),
          fc.constant({}),
        ),
        (which, cut, replacement) => {
          const text = JSON.stringify(copy(samples[which]));
          const edit = text.slice(0, cut) + JSON.stringify(replacement) + text.slice(cut + 3);
          for (const schema of [ClientMessageSchema, ServerMessageSchema]) {
            const result = decodeMessage(edit, schema);
            if (!(result instanceof ProtocolError)) {
              // Whatever got through must survive its own encoder.
              encodeMessage(result);
            }
          }
          return true;
        },
      ),
      { numRuns: 3000 },
    );
  });
});
