import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { fastify, type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { pino, type Logger } from 'pino';
import { WebSocket, WebSocketServer } from 'ws';
import { MAX_CLIENT_FRAME_BYTES, type Transport } from '@minesweeper/protocol';
import type { LogLevel, ServerConfig } from './config.js';
import { isOriginAllowed } from './net/origin.js';
import { ServerSocket } from './net/ServerSocket.js';

/** The path of the WebSocket endpoint. A query string is allowed and ignored. */
const WS_PATH = '/ws';

/** How long a shutdown waits for clients to answer the close handshake before it cuts them off. */
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 5000;

/** The longest piece of client-supplied text (an origin, a path) that is written to the log. */
const MAX_LOGGED_TEXT = 200;

/** Close code for "the server hit an unexpected condition" (RFC 6455, 1011). */
const INTERNAL_ERROR = 1011;

/** Close code for "the endpoint is going away", used for a server shutdown (RFC 6455, 1001). */
const GOING_AWAY = 1001;

/** Levels at which the health check may keep its own level of `warn` without getting louder than the server. */
const QUIET_LEVELS: ReadonlySet<LogLevel> = new Set(['fatal', 'error', 'warn', 'silent']);

/** What a handler learns about the connection that it is given. */
export interface ConnectionContext {
  /** An id that is unique to this connection and appears in every log line about it. */
  readonly connectionId: string;
  /** A logger that already carries `connId`, for the handler's own log lines. Never log a frame with it. */
  readonly log: FastifyBaseLogger;
  /** The `Origin` header of the upgrade request, or `undefined` for a client that sent none. */
  readonly origin: string | undefined;
  /**
   * The address of the other end of the connection. Not logged by the server itself (what to keep about
   * visitors is a privacy decision of M10-T07); it is here for the rate limits of M9-T03.
   */
  readonly remoteAddress: string | undefined;
}

/**
 * Receives each accepted connection as a `Transport`. It runs in the same tick as the WebSocket's
 * `connection` event, so it may set its `onMessage` and `onClose` handlers without missing a frame.
 */
export type ConnectionHandler = (transport: Transport, context: ConnectionContext) => void;

/** What `createApp` needs. Only `config` is required; the rest is for tests and for the match code. */
export interface AppOptions {
  /** The settings of the process, from `loadConfig`. */
  readonly config: ServerConfig;
  /**
   * Called with every accepted connection. Without it the server accepts connections and drops their
   * frames (logged by size only), so a client cannot make the server hold frames that nobody reads.
   * M5-T04 replaces the default with the match code.
   */
  readonly onConnection?: ConnectionHandler;
  /** Where log lines go, one JSON object per `write`. Defaults to the standard output. */
  readonly logStream?: { write(line: string): void };
  /** Makes the ids of requests and connections. Defaults to random UUIDs; tests give a counter. */
  readonly newId?: () => string;
  /** How long `close` waits for clients to finish the close handshake, in milliseconds. Default 5000. */
  readonly shutdownTimeoutMs?: number;
}

/** The running server, as `createApp` returns it. */
export interface ServerApp {
  /** The Fastify instance, for `inject` in tests and for routes that later tasks add before `listen`. */
  readonly fastify: FastifyInstance<Server, IncomingMessage, ServerResponse, Logger>;
  /** The number of open WebSocket connections. */
  readonly connectionCount: number;
  /**
   * Starts listening on the configured host and port.
   *
   * @returns The address that the server bound to; its port is the real one when the configured port is 0.
   * @throws The system's error (for example `EADDRINUSE`) if the address cannot be bound.
   */
  listen(): Promise<{ host: string; port: number }>;
  /**
   * Shuts the server down gracefully: new upgrades are refused and `/health` answers 503, every open
   * connection is closed with code 1001, and clients that do not finish the close handshake within the
   * shutdown timeout are cut off. Then the listener closes. Calling it again returns the same promise.
   */
  close(): Promise<void>;
}

/** Cuts client-supplied text to a length that is safe to write to a log line. */
function logSafe(text: string | undefined): string | undefined {
  return text === undefined || text.length <= MAX_LOGGED_TEXT
    ? text
    : text.slice(0, MAX_LOGGED_TEXT);
}

/** The default handler: frames have no reader yet, so read them and throw them away. */
function dropFrames(transport: Transport, context: ConnectionContext): void {
  transport.onMessage((frame) => {
    // The size only: a frame is user input and is never logged (the content may carry a resume token).
    context.log.debug({ bytes: Buffer.byteLength(frame) }, 'frame dropped: no consumer');
  });
}

/**
 * Builds the server: a Fastify app with `GET /health` and a `/ws` endpoint, where each accepted WebSocket
 * becomes a `Transport` that is handed to `onConnection`. Nothing listens until `listen` is called, and
 * nothing outside the app (signals, the process exit code) is touched; that is `main.ts`.
 *
 * @remarks `/ws` is refused before the upgrade completes when the server is shutting down (503), when the
 * path is not `/ws` (404) or when the `Origin` header is not on the allow-list (403, see `isOriginAllowed`).
 * `ws` is given `maxPayload: MAX_CLIENT_FRAME_BYTES`, so a larger frame closes the connection with 1009
 * before it is read into memory. A connection that the handler cannot take (it throws) is closed with
 * 1011. The bookkeeping of open connections listens to the raw socket and not to the `Transport`, because
 * a `Transport` has one close handler and the match code will take it.
 *
 * @param options - The configuration and the optional hooks.
 * @returns The app; call `listen` to start it and `close` to stop it.
 *
 * @example
 * ```ts
 * const app = createApp({ config: loadConfig(process.env) });
 * const { port } = await app.listen();
 * // later
 * await app.close();
 * ```
 */
export function createApp(options: AppOptions): ServerApp {
  const { config } = options;
  const newId = options.newId ?? randomUUID;
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  const onConnection = options.onConnection ?? dropFrames;
  const logger = pino({ level: config.logLevel }, options.logStream);
  const app = fastify({
    loggerInstance: logger,
    // Fastify's default log label for the request id is `reqId`.
    genReqId: () => newId(),
  });

  const connections = new Map<string, { socket: WebSocket; transport: ServerSocket }>();
  let shuttingDown = false;
  let closing: Promise<void> | undefined;

  // A monitor polls this often, so it logs only from `warn` up, unless the server is quieter still.
  const healthLogLevel: LogLevel = QUIET_LEVELS.has(config.logLevel) ? config.logLevel : 'warn';
  app.get('/health', { logLevel: healthLogLevel }, (_request, reply) => {
    if (shuttingDown) return reply.code(503).send({ status: 'shutting-down' });
    return reply.send({ status: 'ok' });
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_CLIENT_FRAME_BYTES,
    // The map above is the registry; `ws` would keep a second set of the same sockets.
    clientTracking: false,
  });

  /** Answers an upgrade request with a plain HTTP error and drops the connection. */
  function refuse(
    socket: Duplex,
    status: 403 | 404 | 503,
    reason: string,
    request: IncomingMessage,
  ): void {
    const level = status === 403 ? 'warn' : 'info';
    logger[level](
      {
        status,
        origin: logSafe(request.headers.origin),
        path: logSafe(request.url?.split('?')[0]),
      },
      'upgrade refused',
    );
    const finish = (): void => {
      socket.destroy();
    };
    socket.end(
      `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      finish,
    );
  }

  app.server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // A client can drop the connection at any moment, and an `error` event with no listener would crash
    // the process. `ws` adds its own listener once it takes the socket over; until then this one is it.
    socket.on('error', (error) => {
      logger.debug({ err: error }, 'upgrade socket error');
    });
    if (shuttingDown) return refuse(socket, 503, 'Service Unavailable', request);
    if (request.url?.split('?')[0] !== WS_PATH) return refuse(socket, 404, 'Not Found', request);
    if (!isOriginAllowed(request.headers.origin, config.allowedOrigins)) {
      return refuse(socket, 403, 'Forbidden', request);
    }
    wss.handleUpgrade(request, socket, head, (webSocket) => {
      wss.emit('connection', webSocket, request);
    });
  });

  wss.on('connection', (socket: WebSocket, request: IncomingMessage) => {
    const connectionId = newId();
    const log = logger.child({ connId: connectionId });
    // In the same tick as the `connection` event: `ws` holds no frames for a socket nobody listens to.
    const transport = new ServerSocket(socket);
    connections.set(connectionId, { socket, transport });
    socket.on('error', (error) => {
      log.warn({ err: error }, 'socket error');
    });
    socket.once('close', (code) => {
      connections.delete(connectionId);
      log.info({ code }, 'connection closed');
    });
    log.info({ origin: logSafe(request.headers.origin) }, 'connection opened');
    try {
      onConnection(transport, {
        connectionId,
        log,
        origin: request.headers.origin,
        remoteAddress: request.socket.remoteAddress,
      });
    } catch (error) {
      log.error({ err: error }, 'connection handler failed');
      transport.close(INTERNAL_ERROR);
    }
  });

  async function shutdown(): Promise<void> {
    shuttingDown = true;
    const open = [...connections.values()];
    logger.info({ connections: open.length }, 'shutting down');
    const allClosed = Promise.all(
      open.map(
        ({ socket }) =>
          new Promise<void>((resolve) => {
            if (socket.readyState === WebSocket.CLOSED) resolve();
            else socket.once('close', () => resolve());
          }),
      ),
    );
    for (const { transport } of open) transport.close(GOING_AWAY);
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), shutdownTimeoutMs);
    });
    const outcome = await Promise.race([allClosed.then(() => 'closed' as const), timedOut]);
    clearTimeout(timer);
    if (outcome === 'timeout') {
      logger.warn(
        { connections: connections.size },
        'clients did not close in time; cutting them off',
      );
      for (const { socket } of connections.values()) socket.terminate();
      await allClosed;
    }
    wss.close();
    await app.close();
  }

  return {
    fastify: app,
    get connectionCount(): number {
      return connections.size;
    },
    async listen() {
      await app.listen({ port: config.port, host: config.host });
      const address = app.server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('the server is not listening on a TCP port');
      }
      return { host: address.address, port: address.port };
    },
    close() {
      closing ??= shutdown();
      return closing;
    },
  };
}
