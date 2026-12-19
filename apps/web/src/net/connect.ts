import type { Clock } from '@minesweeper/engine';
import { PROTOCOL_VERSION, encodeMessage } from '@minesweeper/protocol';
import type { ClientMessage, Transport } from '@minesweeper/protocol';
import { RemoteSession } from '../session/RemoteSession.js';
import { SystemClock } from '../session/SystemClock.js';
import { WebSocketTransport } from './WebSocketTransport.js';

// M5-T07. How the lobby reaches the server: where it is, and the one place that turns an open transport into a
// started `RemoteSession` that has said hello. The session owns the transport's one message handler from
// `start()` (M5-T06), so everything the lobby learns, it learns through `session.onServerMessage`, and everything
// it says, it says through `ServerConnection.send`.

/** The port of the server when nothing says otherwise (`PORT` in `.env.example`). */
const DEFAULT_SERVER_PORT = 3000;

/** A connection to the server that the lobby and the race share. */
export interface ServerConnection {
  /** Listens from the moment it is made. Owns the transport: `dispose()` closes it. */
  readonly session: RemoteSession;
  /**
   * Sends one client message, checked against the protocol first.
   *
   * @throws ProtocolError if the message breaks the protocol: that is a bug in the caller, never a user error.
   */
  send(message: ClientMessage): void;
}

/**
 * The address of the server's WebSocket endpoint: the build-time setting `VITE_SERVER_URL` if it is set, else
 * port 3000 on the machine that served the page, so a second device on the LAN reaches the server without any
 * setting (the server must still list the page's address in `ALLOWED_ORIGINS`).
 *
 * @param configured - The value of `VITE_SERVER_URL`, if any.
 * @param page - The protocol and host name of the page (`window.location`).
 * @returns A `ws:` or `wss:` URL.
 * @example
 * ```ts
 * resolveServerUrl(undefined, { protocol: 'http:', hostname: '192.168.1.20' }); // 'ws://192.168.1.20:3000/ws'
 * ```
 */
export function resolveServerUrl(
  configured: string | undefined,
  page: { readonly protocol: string; readonly hostname: string },
): string {
  const set = configured?.trim() ?? '';
  if (set !== '') return set;
  const scheme = page.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${page.hostname}:${DEFAULT_SERVER_PORT}/ws`;
}

/**
 * The server address for this page, from the build setting and `window.location`.
 *
 * @returns A `ws:` or `wss:` URL.
 * @example
 * ```ts
 * const url = serverUrl(); // 'ws://localhost:3000/ws' in `vite dev`
 * ```
 */
export function serverUrl(): string {
  const configured: unknown = import.meta.env['VITE_SERVER_URL'];
  return resolveServerUrl(typeof configured === 'string' ? configured : undefined, window.location);
}

/**
 * Makes a `RemoteSession` over an open transport, starts it and sends `hello`. The `welcome` that answers is
 * the lobby's cue that the server is ready for `create` or `join`.
 *
 * @param transport - An open connection to the server. The session takes over its handlers.
 * @param clock - The clock the session reads. `SystemClock` in the app.
 * @returns The session and a way to send client messages.
 * @example
 * ```ts
 * const { session, send } = connectionOver(transport, new SystemClock());
 * session.onServerMessage((m) => m.type === 'welcome' && send({ type: 'create', modeId: 'race', preset: 'beginner' }));
 * ```
 */
export function connectionOver(transport: Transport, clock: Clock): ServerConnection {
  const session = new RemoteSession(transport, clock);
  session.start();
  const send = (message: ClientMessage): void => {
    transport.send(encodeMessage(message));
  };
  send({ type: 'hello', protocol: PROTOCOL_VERSION });
  return { session, send };
}

/**
 * Opens a WebSocket to the server and returns the connection, hello already sent.
 *
 * @param url - The server's address.
 * @param clock - The clock the session reads. Defaults to `SystemClock`.
 * @param open - How to open a transport; defaults to `WebSocketTransport.connect`. Tests give their own.
 * @returns The connection.
 * @throws Error with a message that `describeConnectFailure` words for the player, if the server cannot be reached.
 * @example
 * ```ts
 * const connection = await connectToServer(serverUrl());
 * ```
 */
export async function connectToServer(
  url: string,
  clock: Clock = new SystemClock(),
  open: (url: string) => Promise<Transport> = (address) => WebSocketTransport.connect(address),
): Promise<ServerConnection> {
  return connectionOver(await open(url), clock);
}
