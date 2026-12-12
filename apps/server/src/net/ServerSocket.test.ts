import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import type { Transport } from '@minesweeper/protocol';
import { ServerSocket } from './ServerSocket.js';

// M5-T02: ServerSocket against a real `ws` server on a loopback port chosen by the system. Nothing here
// leaves the machine, and every socket is torn down after each test.

interface Rig {
  readonly url: string;
  /** The next connection, already wrapped the moment `ws` reported it (as the server skeleton will do). */
  accept(): Promise<{ readonly transport: ServerSocket; readonly raw: WebSocket }>;
  /** A client of this server that is connected and ready. */
  connect(): Promise<WebSocket>;
}

const servers: WebSocketServer[] = [];
const clients: WebSocket[] = [];

async function startRig(): Promise<Rig> {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  servers.push(server);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const url = `ws://127.0.0.1:${port}`;
  return {
    url,
    accept: async () => {
      const [raw] = (await once(server, 'connection')) as [WebSocket];
      return { transport: new ServerSocket(raw), raw };
    },
    connect: async () => {
      const client = new WebSocket(url);
      clients.push(client);
      await once(client, 'open');
      return client;
    },
  };
}

/** Connects a client and returns the server's end of that connection too. */
async function connectPair(): Promise<{
  rig: Rig;
  client: WebSocket;
  transport: ServerSocket;
  raw: WebSocket;
}> {
  const rig = await startRig();
  // `accept` starts waiting for the server's connection event before the client connects.
  const accepted = rig.accept();
  const client = await rig.connect();
  const { transport, raw } = await accepted;
  return { rig, client, transport, raw };
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  for (const server of servers.splice(0)) {
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

describe('ServerSocket', () => {
  it('is open for an open socket and refuses a socket that is not open', async () => {
    const { transport, client } = await connectPair();
    expect(transport.isOpen).toBe(true);
    client.close();
    await once(client, 'close');
    const closed = new WebSocket('ws://127.0.0.1:1'); // never connects
    clients.push(closed);
    closed.on('error', () => undefined);
    expect(() => new ServerSocket(closed)).toThrow(RangeError);
  });

  it('delivers text frames from the client, in order', async () => {
    const { transport, client } = await connectPair();
    const got: string[] = [];
    transport.onMessage((message) => got.push(message));
    client.send('one');
    client.send('two');
    client.send('três ✓ 𝄞');
    await vi.waitFor(() => expect(got).toEqual(['one', 'two', 'três ✓ 𝄞']));
  });

  it('keeps frames that arrive before a handler is set and delivers them, in order, when it is', async () => {
    const { transport, client } = await connectPair();
    client.send('early 1');
    client.send('early 2');
    // Let the frames reach the server before the handler exists.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const got: string[] = [];
    transport.onMessage((message) => got.push(message));
    expect(got).toEqual(['early 1', 'early 2']);
    client.send('late');
    await vi.waitFor(() => expect(got).toEqual(['early 1', 'early 2', 'late']));
  });

  it('lets a second message handler replace the first', async () => {
    const { transport, client } = await connectPair();
    const first: string[] = [];
    const second: string[] = [];
    transport.onMessage((message) => first.push(message));
    transport.onMessage((message) => second.push(message));
    client.send('m');
    await vi.waitFor(() => expect(second).toEqual(['m']));
    expect(first).toEqual([]);
  });

  it('sends text frames to the client, in order', async () => {
    const { transport, client } = await connectPair();
    const got: { text: string; isBinary: boolean }[] = [];
    client.on('message', (data, isBinary) => got.push({ text: data.toString(), isBinary }));
    transport.send('a');
    transport.send('b ✓');
    await vi.waitFor(() =>
      expect(got).toEqual([
        { text: 'a', isBinary: false },
        { text: 'b ✓', isBinary: false },
      ]),
    );
  });

  it('closes with 1003 and delivers nothing when the client sends a binary frame', async () => {
    const { transport, client } = await connectPair();
    const got: string[] = [];
    const closes: number[] = [];
    transport.onMessage((message) => got.push(message));
    transport.onClose((code) => closes.push(code));
    client.send(Buffer.from([1, 2, 3]));
    await vi.waitFor(() => expect(closes).toEqual([1003]));
    expect(got).toEqual([]);
    expect(transport.isOpen).toBe(false);
  });

  it('close() defaults to 1000: the client sees it, onClose is called once, isOpen is false at once', async () => {
    const { transport, client } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    const clientClosed = once(client, 'close') as Promise<[number]>;
    transport.close();
    expect(transport.isOpen).toBe(false);
    const [clientCode] = await clientClosed;
    expect(clientCode).toBe(1000);
    await vi.waitFor(() => expect(closes).toEqual([1000]));
  });

  it('close(1001) is what a shutdown uses', async () => {
    const { transport, client } = await connectPair();
    const clientClosed = once(client, 'close') as Promise<[number]>;
    transport.close(1001);
    expect((await clientClosed)[0]).toBe(1001);
  });

  it('close(4000) sends an application code', async () => {
    const { transport, client } = await connectPair();
    const clientClosed = once(client, 'close') as Promise<[number]>;
    transport.close(4000);
    expect((await clientClosed)[0]).toBe(4000);
  });

  it('refuses a close code that a WebSocket cannot send, and stays open', async () => {
    const { transport } = await connectPair();
    expect(() => transport.close(1006)).toThrow();
    expect(transport.isOpen).toBe(true);
  });

  it('ignores a second close()', async () => {
    const { transport, client } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    const clientClosed = once(client, 'close') as Promise<[number]>;
    transport.close(4001);
    transport.close(4002);
    transport.close();
    expect((await clientClosed)[0]).toBe(4001);
    await vi.waitFor(() => expect(closes).toEqual([4001]));
  });

  it('reports the code of a close that the client starts', async () => {
    const { transport, client } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    client.close(4003);
    await vi.waitFor(() => expect(closes).toEqual([4003]));
    expect(transport.isOpen).toBe(false);
  });

  it('reports 1006 when the client vanishes without a close frame', async () => {
    const { transport, client } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    client.terminate();
    await vi.waitFor(() => expect(closes).toEqual([1006]));
    expect(transport.isOpen).toBe(false);
  });

  it('tells a close handler that is set after the close, at once', async () => {
    const { transport, client } = await connectPair();
    client.close(4004);
    await vi.waitFor(() => expect(transport.isOpen).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    expect(closes).toEqual([4004]);
  });

  it('ignores send() while closing and after the close, without throwing', async () => {
    const { transport, client } = await connectPair();
    const got: string[] = [];
    client.on('message', (data) => got.push(data.toString()));
    transport.close();
    expect(() => transport.send('while closing')).not.toThrow();
    await once(client, 'close');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(() => transport.send('after close')).not.toThrow();
    expect(got).toEqual([]);
  });

  it('does not deliver frames after the close', async () => {
    const { transport, client } = await connectPair();
    const got: string[] = [];
    transport.onMessage((message) => got.push(message));
    client.send('before');
    await vi.waitFor(() => expect(got).toEqual(['before']));
    transport.close();
    await once(client, 'close');
    expect(got).toEqual(['before']);
  });

  it('survives an error event on the socket (the close that follows is reported)', async () => {
    const { transport, raw } = await connectPair();
    const closes: number[] = [];
    transport.onClose((code) => closes.push(code));
    expect(() => raw.emit('error', new Error('socket failure'))).not.toThrow();
    raw.terminate();
    await vi.waitFor(() => expect(closes).toEqual([1006]));
  });

  it('does not deliver a frame that a misbehaving socket reports after the close, and reports the close once', async () => {
    const { transport, raw } = await connectPair();
    const got: string[] = [];
    const closes: number[] = [];
    transport.onMessage((message) => got.push(message));
    transport.onClose((code) => closes.push(code));
    raw.emit('close', 4100, Buffer.alloc(0));
    raw.emit('message', Buffer.from('ghost'), false);
    raw.emit('close', 4101, Buffer.alloc(0));
    expect(got).toEqual([]);
    expect(closes).toEqual([4100]);
  });

  it('is a Transport', async () => {
    const { transport } = await connectPair();
    const asTransport: Transport = transport;
    expect(asTransport.isOpen).toBe(true);
  });
});
