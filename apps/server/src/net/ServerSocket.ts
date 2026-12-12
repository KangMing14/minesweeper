import type { Transport } from '@minesweeper/protocol';
import { WebSocket } from 'ws';

/** Close code for "this endpoint cannot accept this kind of data" (RFC 6455, 1003). */
const UNSUPPORTED_DATA = 1003;

/**
 * The server's end of one WebSocket connection, as a `Transport` (ADR-004, Adapter). It wraps a socket that
 * `ws` has already opened, so the match code that sits on top of it never sees `ws`.
 *
 * @remarks The contract is that of the protocol's `Transport`, with these details of the `ws` socket:
 *
 * - **Text only.** A binary frame from the client closes the connection with code 1003 and is not delivered.
 *   Invalid UTF-8 in a text frame is refused by `ws` itself (close code 1007).
 * - **Close codes.** `close(code)` accepts what `ws` accepts: 1000 to 1014 except 1004, 1005 and 1006, and
 *   3000 to 4999. Any other code throws from `ws` and leaves the connection open, because it is a mistake of
 *   the caller. The server's graceful shutdown uses 1001 (M5-T03). `onClose` reports the code of the close
 *   frame, 1005 when the peer sent none and 1006 when the connection dropped without one.
 * - **Socket errors** are swallowed here: `ws` always follows an error with a close event, which is what the
 *   transport reports (as 1006), and an unhandled `error` event would crash the process. Logging belongs to
 *   the server skeleton, which knows the connection's id (M5-T03).
 * - **Create it in the `connection` handler**, in the same tick that `ws` reports the socket. `ws` does not
 *   hold messages for a socket without a listener, so one created later can miss frames that arrived first;
 *   this class starts listening in its constructor and keeps what arrives until `onMessage` is called.
 * - **Limits are the server's.** The frame size limit (`maxPayload`) and rate limits are set where the
 *   `ws` server is made (M5-T03, M9-T03), not here.
 *
 * @example
 * ```ts
 * const server = new WebSocketServer({ port: 8080 });
 * server.on('connection', (socket) => {
 *   const transport = new ServerSocket(socket); // wrap it in the same tick
 *   transport.onMessage((frame) => transport.send(frame));
 * });
 * ```
 */
export class ServerSocket implements Transport {
  readonly #socket: WebSocket;
  #messageHandler: ((message: string) => void) | undefined;
  #closeHandler: ((code: number) => void) | undefined;
  #closeCode: number | undefined;
  readonly #kept: string[] = [];

  /**
   * Wraps an open `ws` socket and starts listening to it.
   *
   * @param socket - A socket whose `readyState` is `OPEN`, as `ws` gives it to the `connection` handler.
   * @throws RangeError if the socket is not open.
   */
  constructor(socket: WebSocket) {
    if (socket.readyState !== WebSocket.OPEN) {
      throw new RangeError('socket must be open');
    }
    this.#socket = socket;
    // Text frames then always arrive as a Buffer, which `receive` relies on.
    socket.binaryType = 'nodebuffer';
    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        socket.close(UNSUPPORTED_DATA);
        return;
      }
      this.#receive(data.toString());
    });
    socket.on('close', (code) => this.#announceClose(code));
    socket.on('error', () => undefined);
  }

  /** True while the connection can carry frames; false once it is closing or closed. */
  get isOpen(): boolean {
    return this.#socket.readyState === WebSocket.OPEN;
  }

  /**
   * Sends one text frame. Does nothing, and does not throw, when the transport is not open.
   *
   * @param message - The frame, usually the output of `encodeMessage`.
   */
  send(message: string): void {
    if (!this.isOpen) return;
    // The callback is there so that a write error is not thrown at the caller or raised as an event; the
    // close that `ws` reports next is how the failure becomes visible.
    this.#socket.send(message, () => undefined);
  }

  /**
   * Sets the function that receives every frame from the other end, replacing an earlier one. Frames kept
   * from before this call are handed to it first, in order.
   *
   * @param handler - Called once per frame.
   */
  onMessage(handler: (message: string) => void): void {
    this.#messageHandler = handler;
    // Read the handler on every step: it may replace itself or close the transport.
    while (this.#messageHandler === handler) {
      const kept = this.#kept.shift();
      if (kept === undefined) return;
      handler(kept);
    }
  }

  /**
   * Sets the function that is told when the connection has closed, replacing an earlier one. If the
   * connection has already closed, it is called at once.
   *
   * @param handler - Called with the close code.
   */
  onClose(handler: (code: number) => void): void {
    this.#closeHandler = handler;
    if (this.#closeCode !== undefined) handler(this.#closeCode);
  }

  /**
   * Starts the closing handshake; does nothing if the socket is already closing or closed. `isOpen` is
   * false from this call on.
   *
   * @param code - The close code, 1000 when omitted. `ws` throws for a code that cannot be sent (see the
   * class description), and the connection stays open.
   */
  close(code = 1000): void {
    if (!this.isOpen) return;
    this.#socket.close(code);
  }

  #receive(message: string): void {
    if (this.#closeCode !== undefined) return;
    if (this.#messageHandler === undefined) this.#kept.push(message);
    else this.#messageHandler(message);
  }

  #announceClose(code: number): void {
    if (this.#closeCode !== undefined) return;
    this.#closeCode = code;
    this.#closeHandler?.(code);
  }
}
