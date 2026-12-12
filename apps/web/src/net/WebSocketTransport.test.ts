// @vitest-environment node
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import type { WebSocket as ServerWebSocket } from 'ws';
import type { Transport } from '@minesweeper/protocol';
import { WebSocketTransport } from './WebSocketTransport.js';

// M5-T02: the browser adapter against a real `ws` server on a loopback port.
//
// Why the node environment: under jsdom the global `WebSocket` is still Node's own (undici), and it fails
// when it dispatches events with jsdom's `Event` class. In plain Node the same `WebSocket` works, and it is
// the standard WebSocket API that the adapter is written against. This checks the adapter's logic and the
// wire behaviour with a real server; it does not check a browser's own `WebSocket`, which M5-T08 does with
// Playwright. A browser refuses close codes other than 1000 and 3000 to 4999; Node's WebSocket does too, so
// the "cannot be sent" tests below are real here.

const servers: WebSocketServer[] = [];
const sockets: WebSocket[] = [];

interface Rig {
  readonly url: string;
  /** The server's end of the next connection. */
  accept(): Promise<ServerWebSocket>;
}

async function startRig(): Promise<Rig> {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  servers.push(server);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    url: `ws://127.0.0.1:${port}`,
    accept: async () => ((await once(server, 'connection')) as [ServerWebSocket])[0],
  };
}

/** A connected adapter and the server's end of the same connection. */
async function connectPair(): Promise<{
  transport: WebSocketTransport;
  peer: ServerWebSocket;
  rig: Rig;
}> {
  const rig = await startRig();
  const accepted = rig.accept();
  const transport = await WebSocketTransport.connect(rig.url);
  const peer = await accepted;
  return { transport, peer, rig };
}

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  for (const server of servers.splice(0)) {
    for (const client of server.clients) client.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('WebSocketTransport.connect', () => {
  it('resolves with an open transport once the connection is up', async () => {
    const { transport } = await connectPair();
    expect(transport.isOpen).toBe(true);
  });

  it('rejects, with a readable message, when nothing is listening', async () => {
    const rig = await startRig();
    const dead = rig.url.replace(/:\d+$/, ':1');
    await expect(WebSocketTransport.connect(dead)).rejects.toThrow('could not connect');
  });

  it('rejects, with a readable message, for an address that is not a WebSocket URL', async () => {
    // (`http://` is valid: the WebSocket standard maps it to `ws://`.)
    for (const address of ['ftp://localhost:1', 'localhost:3000', 'not a url', '']) {
      await expect(WebSocketTransport.connect(address)).rejects.toThrow(
        'not a valid server address',
      );
    }
  });
});

describe('WebSocketTransport constructor', () => {
  it('refuses a socket that is not open yet', async () => {
    const rig = await startRig();
    const connecting = new WebSocket(rig.url);
    sockets.push(connecting);
    expect(() => new WebSocketTransport(connecting)).toThrow(RangeError);
  });
});

describe('WebSocketTransport', () => {
  it('delivers text frames from the server, in order', async () => {
    const { transport, peer } = await connectPair();
    const got: string[] = [];
    transport.onMessage((message) => got.push(message));
    peer.send('one');
    peer.send('two');
    peer.send('três ✓ 𝄞');
    await vi.waitFor(() => expect(got).toEqual(['one', 'two', 'três ✓ 𝄞']));
  });

  it('keeps frames that arrive before a handler is set and delivers them, in order, when it is', async () => {
    const { transport, peer } = await connectPair();
    peer.send('early 1');
    peer.send('early 2');
    await pause(50);
    const got: string[] = [];
    transport.onMessage((message) => got.push(message));
    expect(got).toEqual(['early 1', 'early 2']);
    peer.send('late');
    await vi.waitFor(() => expect(got).toEqual(['early 1', 'early 2', 'late']));
  });

  it('lets a second message handler replace the first', async () => {
    const { transport, peer } = await connectPair();
    const first: string[] = [];
    const second: string[] = [];
    transport.onMessage((message) => first.push(message));
    transport.onMessage((message) => second.push(message));
    peer.send('m');
    await vi.waitFor(() => expect(second).toEqual(['m']));
    expect(first).toEqual([]);
  });

  it('sends text frames to the server, in order', async () => {
    const { transport, peer } = await connectPair();
    const got: { text: string; isBinary: boolean }[] = [];
    peer.on('message', (data, isBinary) => got.push({ text: data.toString(), isBinary }));
    transport.send('a');
    transport.send('b ✓');
    await vi.waitFor(() =>
      expect(got).toEqual([
        { text: 'a', isBinary: false },
        { text: 'b ✓', isBinary: false },
      ]),
    );
  });

  it('closes, with an application code, and delivers nothing when the server sends a binary frame', async () => {
    const { transport, peer } = await connectPair();
    const got: string[] = [];
    const closes: number[] = [];
    transport.onMessage((message) => got.push(message));
    transport.onClose((code) => closes.push(code));
    const peerClosed = once(peer, 'close') as Promise<[number]>;
    peer.send(Buffer.from([1, 2, 3]));
    expect((await peerClosed)[0]).toBe(4003);
    await vi.waitFor(() => expect(closes).toHaveLength(1));
    expect(got).toEqual([]);
    expect(transport.isOpen).toBe(false);
  });

  it('close() defaults to 1000: the server sees it, isOpen is false at once, onClose is called once', async () => {
    const { transport, peer } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    const peerClosed = once(peer, 'close') as Promise<[number]>;
    transport.close();
    expect(transport.isOpen).toBe(false);
    expect((await peerClosed)[0]).toBe(1000);
    await vi.waitFor(() => expect(closes).toHaveLength(1));
  });

  it('close(4000) sends an application code', async () => {
    const { transport, peer } = await connectPair();
    const peerClosed = once(peer, 'close') as Promise<[number]>;
    transport.close(4000);
    expect((await peerClosed)[0]).toBe(4000);
  });

  it.each([1001, 1006, 999, 5000, 2999, 1000.5, Number.NaN])(
    'close(%s): a browser may not send that code, so the adapter closes without one instead of throwing',
    async (code) => {
      const { transport, peer } = await connectPair();
      const peerClosed = once(peer, 'close') as Promise<[number]>;
      expect(() => transport.close(code)).not.toThrow();
      expect(transport.isOpen).toBe(false);
      expect((await peerClosed)[0]).toBe(1005);
    },
  );

  it('ignores a second close()', async () => {
    const { transport, peer } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    const peerClosed = once(peer, 'close') as Promise<[number]>;
    transport.close(4001);
    transport.close(4002);
    transport.close();
    expect((await peerClosed)[0]).toBe(4001);
    await vi.waitFor(() => expect(closes).toHaveLength(1));
    await pause(20);
    expect(closes).toHaveLength(1);
  });

  it('reports the code of a close that the server starts', async () => {
    const { transport, peer } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    peer.close(4004);
    await vi.waitFor(() => expect(closes).toEqual([4004]));
    expect(transport.isOpen).toBe(false);
  });

  it('reports 1006 when the server vanishes without a close frame', async () => {
    const { transport, peer } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    peer.terminate();
    await vi.waitFor(() => expect(closes).toEqual([1006]));
    expect(transport.isOpen).toBe(false);
  });

  it('tells a close handler that is set after the close, at once', async () => {
    const { transport, peer } = await connectPair();
    peer.close(4005);
    await vi.waitFor(() => expect(transport.isOpen).toBe(false));
    await pause(50);
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    expect(closes).toEqual([4005]);
  });

  it('ignores send() while closing and after the close, without throwing', async () => {
    const { transport, peer } = await connectPair();
    const got: string[] = [];
    peer.on('message', (data) => got.push(data.toString()));
    transport.close();
    expect(() => transport.send('while closing')).not.toThrow();
    await once(peer, 'close');
    await pause(20);
    expect(() => transport.send('after close')).not.toThrow();
    expect(got).toEqual([]);
  });

  it('does not deliver frames after the close', async () => {
    const { transport, peer } = await connectPair();
    const got: string[] = [];
    const closes: number[] = [];
    transport.onMessage((message) => got.push(message));
    transport.onClose((code) => closes.push(code));
    peer.send('before');
    await vi.waitFor(() => expect(got).toEqual(['before']));
    peer.close();
    await vi.waitFor(() => expect(closes).toHaveLength(1));
    expect(got).toEqual(['before']);
  });

  it('is a Transport', async () => {
    const { transport } = await connectPair();
    const asTransport: Transport = transport;
    expect(asTransport.isOpen).toBe(true);
  });
});
