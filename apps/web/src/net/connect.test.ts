import {
  ClientMessageSchema,
  InMemoryTransport,
  PROTOCOL_VERSION,
  ProtocolError,
  decodeMessage,
  encodeMessage,
} from '@minesweeper/protocol';
import type { ClientMessage, Transport } from '@minesweeper/protocol';
import { describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../../test/sessionKit.js';
import { connectToServer, connectionOver, resolveServerUrl, serverUrl } from './connect.js';

// M5-T07. How the lobby reaches the server: the address, and the one place that turns an open transport into a
// started `RemoteSession` that has already said hello.

function framesFrom(transport: Transport): ClientMessage[] {
  const frames: ClientMessage[] = [];
  transport.onMessage((raw) => {
    const message = decodeMessage(raw, ClientMessageSchema);
    if (message instanceof ProtocolError) throw new Error(message.reason);
    frames.push(message);
  });
  return frames;
}

describe('resolveServerUrl', () => {
  const page = { protocol: 'http:', hostname: 'localhost' };

  it('uses the configured address when there is one', () => {
    expect(resolveServerUrl('wss://play.example.org/ws', page)).toBe('wss://play.example.org/ws');
    expect(resolveServerUrl('  ws://10.0.0.5:4000/ws  ', page)).toBe('ws://10.0.0.5:4000/ws');
  });

  it('falls back to port 3000 on the host that served the page, so a LAN device needs no setting', () => {
    expect(resolveServerUrl(undefined, page)).toBe('ws://localhost:3000/ws');
    expect(resolveServerUrl('', page)).toBe('ws://localhost:3000/ws');
    expect(resolveServerUrl('   ', page)).toBe('ws://localhost:3000/ws');
    expect(resolveServerUrl(undefined, { protocol: 'http:', hostname: '192.168.1.20' })).toBe(
      'ws://192.168.1.20:3000/ws',
    );
  });

  it('uses a secure socket when the page is secure', () => {
    expect(resolveServerUrl(undefined, { protocol: 'https:', hostname: 'play.example.org' })).toBe(
      'wss://play.example.org:3000/ws',
    );
  });
});

describe('connectionOver', () => {
  it('starts the session and says hello first, with the protocol version', () => {
    const [clientEnd, serverEnd] = InMemoryTransport.pair();
    const frames = framesFrom(serverEnd);
    connectionOver(clientEnd, new FakeClock());
    expect(frames).toEqual([{ type: 'hello', protocol: PROTOCOL_VERSION }]);
  });

  it('listens from the start: the session hands every server frame to its taps', () => {
    const [clientEnd, serverEnd] = InMemoryTransport.pair();
    const { session } = connectionOver(clientEnd, new FakeClock());
    const heard: string[] = [];
    session.onServerMessage((message) => heard.push(message.type));
    serverEnd.send(
      encodeMessage({ type: 'welcome', playerId: 'p1', resumeToken: 't', serverTimeMs: 5 }),
    );
    expect(heard).toEqual(['welcome']);
  });

  it('sends client messages through the same transport, validated', () => {
    const [clientEnd, serverEnd] = InMemoryTransport.pair();
    const frames = framesFrom(serverEnd);
    const connection = connectionOver(clientEnd, new FakeClock());
    connection.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    connection.send({ type: 'join', code: 'ABC234' });
    connection.send({ type: 'ready' });
    expect(frames.slice(1)).toEqual([
      { type: 'create', modeId: 'race', preset: 'beginner' },
      { type: 'join', code: 'ABC234' },
      { type: 'ready' },
    ]);
  });

  it('throws on a message that breaks the protocol instead of sending it', () => {
    const [clientEnd] = InMemoryTransport.pair();
    const connection = connectionOver(clientEnd, new FakeClock());
    expect(() => {
      connection.send({ type: 'join', code: '' });
    }).toThrow(ProtocolError);
  });
});

describe('connectToServer', () => {
  it('opens the address it is given and returns the connection', async () => {
    const [clientEnd, serverEnd] = InMemoryTransport.pair();
    const frames = framesFrom(serverEnd);
    const open = vi.fn(() => Promise.resolve(clientEnd));
    const connection = await connectToServer('ws://example.test/ws', new FakeClock(), open);
    expect(open).toHaveBeenCalledWith('ws://example.test/ws');
    expect(connection.session).toBeDefined();
    expect(frames[0]).toEqual({ type: 'hello', protocol: PROTOCOL_VERSION });
  });

  it('passes the failure of the transport on, so the screen can show it', async () => {
    const open = (): Promise<Transport> =>
      Promise.reject(new Error('could not connect to the server'));
    await expect(connectToServer('ws://nowhere.test/ws', new FakeClock(), open)).rejects.toThrow(
      'could not connect',
    );
  });
});

describe('serverUrl', () => {
  it('reads the build setting when there is one', () => {
    vi.stubEnv('VITE_SERVER_URL', 'wss://play.example.org/ws');
    expect(serverUrl()).toBe('wss://play.example.org/ws');
    vi.unstubAllEnvs();
  });

  it('otherwise uses the host of the page, on port 3000', () => {
    vi.stubEnv('VITE_SERVER_URL', '');
    expect(serverUrl()).toBe(`ws://${window.location.hostname}:3000/ws`);
    vi.unstubAllEnvs();
  });
});

describe('connectToServer with the real browser transport', () => {
  it('rejects an address that is not a WebSocket address, with a message the screen can word', async () => {
    await expect(connectToServer('this is not an address', new FakeClock())).rejects.toThrow(
      'not a valid server address',
    );
  });
});
