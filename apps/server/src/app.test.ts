import { randomBytes } from 'node:crypto';
import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { Transport } from '@minesweeper/protocol';
import { MAX_CLIENT_FRAME_BYTES } from '@minesweeper/protocol';
import { createApp, type ConnectionContext, type ServerApp } from './app.js';
import type { LogLevel, ServerConfig } from './config.js';

const ORIGIN = 'http://localhost:5173';

/** Collects the lines that pino writes, so a test can read what the server logged. */
class LogCapture {
  readonly lines: string[] = [];
  /** The stream interface that pino writes to. */
  write = (line: string): void => {
    this.lines.push(line);
  };
  records(): Record<string, unknown>[] {
    return this.lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  }
  text(): string {
    return this.lines.join('');
  }
}

const apps: ServerApp[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

interface Started {
  readonly app: ServerApp;
  readonly port: number;
  readonly seen: { transport: Transport; context: ConnectionContext }[];
  readonly logs: LogCapture;
}

/** Starts an app on a free loopback port. The connection handler records what it is given. */
async function start(
  options: {
    logLevel?: LogLevel;
    shutdownTimeoutMs?: number;
    onConnection?: (transport: Transport, context: ConnectionContext) => void;
    useDefaultHandler?: boolean;
  } = {},
): Promise<Started> {
  const seen: Started['seen'] = [];
  const logs = new LogCapture();
  let counter = 0;
  const config: ServerConfig = {
    port: 0,
    host: '127.0.0.1',
    allowedOrigins: [ORIGIN],
    logLevel: options.logLevel ?? 'silent',
  };
  const app = createApp({
    config,
    logStream: logs,
    newId: () => `id-${++counter}`,
    ...(options.shutdownTimeoutMs === undefined
      ? {}
      : { shutdownTimeoutMs: options.shutdownTimeoutMs }),
    ...(options.useDefaultHandler === true
      ? {}
      : {
          onConnection:
            options.onConnection ??
            ((transport, context) => {
              seen.push({ transport, context });
            }),
        }),
  });
  apps.push(app);
  const address = await app.listen();
  return { app, port: address.port, seen, logs };
}

/** Resolves when `predicate` is true, polling; fails with a clear message instead of hanging. */
async function until(predicate: () => boolean, what: string, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** Opens a WebSocket and resolves once it is open; rejects with the HTTP status if the upgrade is refused. */
function connect(port: number, origin: string | null = ORIGIN, path = '/ws'): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, {
      ...(origin === null ? {} : { origin }),
    });
    socket.once('open', () => resolve(socket));
    socket.once('unexpected-response', (_request, response) => {
      reject(new Error(`status ${response.statusCode}`));
      response.resume();
    });
    socket.once('error', (error) => reject(error));
  });
}

/** Resolves with the close code of a client socket. */
function closeCode(socket: WebSocket): Promise<number> {
  return new Promise((resolve) => {
    if (socket.readyState === WebSocket.CLOSED) resolve(-1);
    socket.once('close', (code) => resolve(code));
  });
}

/** Sends a ping and waits for the pong: by then the server has handled every frame sent before it. */
function roundTrip(socket: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    socket.once('pong', () => resolve());
    socket.ping();
  });
}

/** Opens a plain TCP connection and sends a WebSocket upgrade request, without any WebSocket library. */
function rawUpgrade(
  port: number,
  { path = '/ws', origin = ORIGIN }: { path?: string; origin?: string | null } = {},
): { socket: net.Socket; response: Promise<string> } {
  const socket = net.connect(port, '127.0.0.1');
  socket.on('error', () => undefined);
  const response = new Promise<string>((resolve) => {
    let received = '';
    socket.on('data', (chunk: Buffer) => {
      received += chunk.toString('latin1');
      if (received.includes('\r\n\r\n')) resolve(received.split('\r\n')[0] ?? '');
    });
    socket.on('close', () => resolve(received.split('\r\n')[0] ?? ''));
  });
  socket.write(
    [
      `GET ${path} HTTP/1.1`,
      `Host: 127.0.0.1:${port}`,
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`,
      'Sec-WebSocket-Version: 13',
      ...(origin === null ? [] : [`Origin: ${origin}`]),
      '',
      '',
    ].join('\r\n'),
  );
  return { socket, response };
}

/** Fails the test if the process sees an unhandled rejection or an uncaught exception while `run` works. */
async function expectNoProcessErrors(run: () => Promise<void>): Promise<void> {
  const problems: unknown[] = [];
  const onProblem = (error: unknown): void => {
    problems.push(error);
  };
  process.on('unhandledRejection', onProblem);
  process.on('uncaughtException', onProblem);
  try {
    await run();
    // Give an error that is raised on a later turn of the event loop the chance to show up.
    await new Promise((resolve) => setTimeout(resolve, 50));
  } finally {
    process.off('unhandledRejection', onProblem);
    process.off('uncaughtException', onProblem);
  }
  expect(problems).toEqual([]);
}

describe('GET /health', () => {
  it('answers 200 with a small JSON body', async () => {
    const { app } = await start();
    const response = await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('answers over a real TCP connection too', async () => {
    const { port } = await start();
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers 404 for a path that does not exist', async () => {
    const { app } = await start();
    const response = await app.fastify.inject({ method: 'GET', url: '/nothing-here' });
    expect(response.statusCode).toBe(404);
  });

  it('works on an app that is not listening', async () => {
    const app = createApp({
      config: { port: 0, host: '127.0.0.1', allowedOrigins: [ORIGIN], logLevel: 'silent' },
    });
    apps.push(app);
    const response = await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
  });
});

describe('listen', () => {
  it('reports the port that the system chose when the configured port is 0', async () => {
    const { port } = await start();
    expect(port).toBeGreaterThan(0);
  });

  it('rejects with the system error when the port is already in use', async () => {
    const first = await start();
    const second = createApp({
      config: { port: first.port, host: '127.0.0.1', allowedOrigins: [ORIGIN], logLevel: 'silent' },
    });
    apps.push(second);
    await expect(second.listen()).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });
});

describe('/ws upgrade', () => {
  it('accepts an allowed origin and hands the connection over as a Transport', async () => {
    const { port, seen, app } = await start();
    const client = await connect(port);
    await until(() => seen.length === 1, 'the connection handler');
    const [first] = seen;
    expect(first?.transport.isOpen).toBe(true);
    expect(first?.context.origin).toBe(ORIGIN);
    expect(typeof first?.context.connectionId).toBe('string');
    expect(first?.context.connectionId).not.toBe('');
    expect(app.connectionCount).toBe(1);
    client.close();
  });

  it('carries frames in both directions through the Transport', async () => {
    const { port } = await start({
      onConnection: (transport) => {
        transport.onMessage((frame) => transport.send(`echo:${frame}`));
      },
    });
    const client = await connect(port);
    const reply = new Promise<string>((resolve) =>
      client.once('message', (data) => resolve(String(data))),
    );
    client.send('hello');
    expect(await reply).toBe('echo:hello');
    client.close();
  });

  it('accepts a request with no Origin header (not a browser)', async () => {
    const { port, seen } = await start();
    const client = await connect(port, null);
    await until(() => seen.length === 1, 'the connection handler');
    expect(seen[0]?.context.origin).toBeUndefined();
    client.close();
  });

  it('accepts a query string on /ws', async () => {
    const { port, seen } = await start();
    const client = await connect(port, ORIGIN, '/ws?client=test');
    await until(() => seen.length === 1, 'the connection handler');
    client.close();
  });

  it('rejects a disallowed origin with 403 and never calls the handler', async () => {
    const { port, seen, app } = await start();
    await expect(connect(port, 'http://evil.example')).rejects.toThrow('status 403');
    await expect(connect(port, 'null')).rejects.toThrow('status 403');
    expect(seen).toEqual([]);
    expect(app.connectionCount).toBe(0);
  });

  it('rejects any other path with 404', async () => {
    const { port, seen } = await start();
    await expect(connect(port, ORIGIN, '/')).rejects.toThrow('status 404');
    await expect(connect(port, ORIGIN, '/ws/extra')).rejects.toThrow('status 404');
    await expect(connect(port, ORIGIN, '/wss')).rejects.toThrow('status 404');
    expect(seen).toEqual([]);
  });

  it('answers a refused origin with the 403 status line on the wire', async () => {
    const { port } = await start();
    const { socket, response } = rawUpgrade(port, { origin: 'http://evil.example' });
    expect(await response).toBe('HTTP/1.1 403 Forbidden');
    socket.destroy();
  });

  it('gives every connection its own id', async () => {
    const { port, seen } = await start();
    const clients = await Promise.all([connect(port), connect(port), connect(port)]);
    await until(() => seen.length === 3, 'three connections');
    const ids = new Set(seen.map((entry) => entry.context.connectionId));
    expect(ids.size).toBe(3);
    clients.forEach((client) => client.close());
  });

  it('counts open connections and forgets a connection that closes', async () => {
    const { port, app } = await start();
    const a = await connect(port);
    const b = await connect(port);
    await until(() => app.connectionCount === 2, 'two connections');
    a.close();
    await until(() => app.connectionCount === 1, 'one connection');
    b.close();
    await until(() => app.connectionCount === 0, 'no connection');
  });

  it('still counts the connection after the handler replaced the Transport close handler', async () => {
    // A Transport has one close handler (M5-T02), and the match code will set its own. The server's
    // bookkeeping must not depend on that handler.
    const { port, app } = await start({
      onConnection: (transport) => {
        transport.onClose(() => undefined);
      },
    });
    const client = await connect(port);
    await until(() => app.connectionCount === 1, 'one connection');
    client.close();
    await until(() => app.connectionCount === 0, 'no connection');
  });
});

describe('frame size', () => {
  it('delivers a frame of exactly MAX_CLIENT_FRAME_BYTES', async () => {
    const frames: string[] = [];
    const { port } = await start({
      onConnection: (transport) => {
        transport.onMessage((frame) => frames.push(frame));
      },
    });
    const client = await connect(port);
    client.send('a'.repeat(MAX_CLIENT_FRAME_BYTES));
    await roundTrip(client);
    expect(frames.map((frame) => frame.length)).toEqual([MAX_CLIENT_FRAME_BYTES]);
    client.close();
  });

  it('closes with 1009 on a larger frame, before the handler sees it, and keeps serving', async () => {
    const frames: string[] = [];
    const { port } = await start({
      onConnection: (transport) => {
        transport.onMessage((frame) => frames.push(frame));
      },
    });
    const client = await connect(port);
    const closed = closeCode(client);
    client.send('a'.repeat(MAX_CLIENT_FRAME_BYTES + 1));
    expect(await closed).toBe(1009);
    expect(frames).toEqual([]);
    const next = await connect(port);
    next.close();
  });
});

describe('a connection with no consumer yet (the skeleton)', () => {
  it('keeps the connection open and drops frames, so nothing piles up', async () => {
    const { port, app } = await start({ useDefaultHandler: true });
    const client = await connect(port);
    client.send('one');
    client.send('two');
    await roundTrip(client);
    expect(client.readyState).toBe(WebSocket.OPEN);
    expect(app.connectionCount).toBe(1);
    client.close();
  });
});

describe('a handler that throws', () => {
  it('closes that connection with 1011, logs the error and keeps serving', async () => {
    let calls = 0;
    const { port, logs, app } = await start({
      logLevel: 'error',
      onConnection: () => {
        calls += 1;
        if (calls === 1) throw new Error('boom from the handler');
      },
    });
    const client = await connect(port);
    expect(await closeCode(client)).toBe(1011);
    const next = await connect(port);
    await until(() => calls === 2, 'the second handler call');
    expect(logs.text()).toContain('boom from the handler');
    next.close();
    await until(() => app.connectionCount === 0, 'no connection');
  });
});

describe('abrupt disconnects', () => {
  it('survive a client that terminates its socket right after the handshake', async () => {
    const { port, app } = await start({ logLevel: 'trace' });
    await expectNoProcessErrors(async () => {
      for (let i = 0; i < 5; i += 1) {
        const client = await connect(port);
        client.send('frame');
        client.terminate();
      }
      await until(() => app.connectionCount === 0, 'no connection');
    });
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    expect(response.status).toBe(200);
  });

  it('survive a client that vanishes in the middle of a handshake', async () => {
    const { port, app } = await start();
    await expectNoProcessErrors(async () => {
      // Half a request, then nothing.
      const half = net.connect(port, '127.0.0.1');
      half.on('error', () => undefined);
      half.write('GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\n');
      half.destroy();
      // A full request, dropped before the response is read.
      const full = rawUpgrade(port);
      full.socket.destroy();
      // A refused request, dropped before the 403 is read.
      const refused = rawUpgrade(port, { origin: 'http://evil.example' });
      refused.socket.resetAndDestroy();
      await until(() => app.connectionCount === 0, 'no connection');
    });
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    expect(response.status).toBe(200);
  });
});

describe('graceful shutdown', () => {
  it('closes every open connection with code 1001 and stops listening', async () => {
    const { app, port } = await start();
    const a = await connect(port);
    const b = await connect(port);
    await until(() => app.connectionCount === 2, 'two connections');
    const codes = Promise.all([closeCode(a), closeCode(b)]);
    await app.close();
    expect(await codes).toEqual([1001, 1001]);
    expect(app.connectionCount).toBe(0);
    await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
  });

  it('can be called twice and returns the same work', async () => {
    const { app } = await start();
    const first = app.close();
    const second = app.close();
    expect(second).toBe(first);
    await first;
    await app.close();
  });

  it('works for an app that never listened', async () => {
    const app = createApp({
      config: { port: 0, host: '127.0.0.1', allowedOrigins: [ORIGIN], logLevel: 'silent' },
    });
    await expect(app.close()).resolves.toBeUndefined();
  });

  it('ends a connection whose client ignores the close handshake, after the timeout', async () => {
    const { app, port } = await start({ shutdownTimeoutMs: 100 });
    const stalled = rawUpgrade(port);
    expect(await stalled.response).toBe('HTTP/1.1 101 Switching Protocols');
    await until(() => app.connectionCount === 1, 'the stalled connection');
    const ended = new Promise<void>((resolve) => stalled.socket.once('close', () => resolve()));
    const started = Date.now();
    await app.close();
    await ended;
    expect(Date.now() - started).toBeGreaterThanOrEqual(90);
    expect(app.connectionCount).toBe(0);
  });

  it('refuses new upgrades and reports 503 on /health while it is shutting down', async () => {
    const { app, port } = await start({ shutdownTimeoutMs: 400 });
    const stalled = rawUpgrade(port);
    expect(await stalled.response).toBe('HTTP/1.1 101 Switching Protocols');
    await until(() => app.connectionCount === 1, 'the stalled connection');
    const closing = app.close();
    const late = rawUpgrade(port);
    expect(await late.response).toBe('HTTP/1.1 503 Service Unavailable');
    const health = await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(503);
    expect(health.json()).toEqual({ status: 'shutting-down' });
    await closing;
    late.socket.destroy();
  });

  it('leaves no timer behind when every client answers the close', async () => {
    const { app, port } = await start({ shutdownTimeoutMs: 60_000 });
    const client = await connect(port);
    await until(() => app.connectionCount === 1, 'one connection');
    const timers = (): number =>
      process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
    const before = timers();
    const closed = closeCode(client);
    await app.close();
    await closed;
    expect(timers()).toBeLessThanOrEqual(before);
  });

  it('does not throw when a connection closes while the shutdown starts', async () => {
    const { app, port } = await start();
    await expectNoProcessErrors(async () => {
      const client = await connect(port);
      await until(() => app.connectionCount === 1, 'one connection');
      client.terminate();
      await app.close();
    });
  });
});

describe('logging', () => {
  it('gives every request a request id, which the log lines carry', async () => {
    const { app, logs } = await start({ logLevel: 'info' });
    await app.fastify.inject({ method: 'GET', url: '/nothing-here' });
    const lines = logs.records().filter((record) => record.reqId !== undefined);
    expect(lines.length).toBeGreaterThan(0);
    expect(new Set(lines.map((record) => record.reqId))).toEqual(new Set(['id-1']));
  });

  it('keeps the health check out of the info log, so a monitor does not fill it', async () => {
    const { app, logs } = await start({ logLevel: 'info' });
    await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(logs.records().filter((record) => record.reqId !== undefined)).toEqual([]);
  });

  it('logs the opening and the closing of a connection with its connection id', async () => {
    const { port, logs, seen, app } = await start({ logLevel: 'info' });
    const client = await connect(port);
    await until(() => seen.length === 1, 'the connection handler');
    client.close(1000);
    await until(() => app.connectionCount === 0, 'no connection');
    const id = seen[0]?.context.connectionId;
    const mine = logs.records().filter((record) => record.connId === id);
    expect(mine.map((record) => record.msg)).toEqual(['connection opened', 'connection closed']);
    expect(mine[1]).toMatchObject({ code: 1000 });
  });

  it('gives the handler a logger that already carries the connection id', async () => {
    const { port, logs, seen } = await start({ logLevel: 'info' });
    const client = await connect(port);
    await until(() => seen.length === 1, 'the connection handler');
    seen[0]?.context.log.info('from the handler');
    const line = logs.records().find((record) => record.msg === 'from the handler');
    expect(line).toMatchObject({ connId: seen[0]?.context.connectionId });
    client.close();
  });

  it('never writes the content of a frame to the log, even at trace level', async () => {
    const marker = 'SECRET-FRAME-CONTENT-4411';
    const { port, logs } = await start({ logLevel: 'trace', useDefaultHandler: true });
    const client = await connect(port);
    client.send(marker);
    await roundTrip(client);
    client.close();
    expect(logs.text()).not.toContain(marker);
    const dropped = logs.records().find((record) => record.msg === 'frame dropped: no consumer');
    expect(dropped).toMatchObject({ bytes: marker.length });
  });

  it('logs a refused origin, cut to a safe length', async () => {
    const { port, logs } = await start({ logLevel: 'info' });
    const long = `http://${'a'.repeat(500)}.example`;
    await expect(connect(port, long)).rejects.toThrow('status 403');
    const line = logs.records().find((record) => record.msg === 'upgrade refused');
    expect(line).toMatchObject({ status: 403 });
    expect(String(line?.origin).length).toBeLessThanOrEqual(200);
  });

  it('logs a socket error with the connection id and keeps the process alive', async () => {
    const { port, logs, seen, app } = await start({ logLevel: 'warn' });
    const client = await connect(port);
    await until(() => seen.length === 1, 'the connection handler');
    client.send('a'.repeat(MAX_CLIENT_FRAME_BYTES + 1));
    await until(() => app.connectionCount === 0, 'no connection');
    const line = logs.records().find((record) => record.msg === 'socket error');
    expect(line).toMatchObject({ connId: seen[0]?.context.connectionId });
  });
});

describe('use of process-wide state', () => {
  it('does not register signal handlers: that is main.ts', async () => {
    const before = process.listenerCount('SIGTERM') + process.listenerCount('SIGINT');
    await start();
    expect(process.listenerCount('SIGTERM') + process.listenerCount('SIGINT')).toBe(before);
  });
});
