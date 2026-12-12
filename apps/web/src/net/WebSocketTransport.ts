import type { Transport } from '@minesweeper/protocol';

/**
 * Close code used when the server sends a frame that is not text. A browser may only send 1000 and 3000 to
 * 4999, so the standard 1003 ("unsupported data") is not available to it; this is the application-range
 * counterpart. Close codes of the application are allocated in `ARCHITECTURE.md` as they arrive (M6).
 */
const UNSUPPORTED_DATA_CODE = 4003;

/** True for a code that a browser's `WebSocket.close` accepts: 1000, or 3000 to 4999. */
function canBeSentByBrowser(code: number): boolean {
  return code === 1000 || (Number.isInteger(code) && code >= 3000 && code <= 4999);
}

/**
 * The browser's end of a WebSocket connection, as a `Transport` (ADR-004, Adapter). `RemoteSession` and the
 * lobby talk to a `Transport`; this class is the only place in the client that knows about `WebSocket`.
 *
 * @remarks The contract is that of the protocol's `Transport`, with these details of the browser:
 *
 * - **Created open.** Use {@link WebSocketTransport.connect}, which resolves once the connection is up. A
 *   transport that could still fail to open would need a "connecting" state that every caller would have to
 *   handle; a failed connection is a rejected promise instead.
 * - **Text only.** A frame that is not a string (a binary frame) closes the connection with code 4003 and is
 *   not delivered. The server never sends one.
 * - **Close codes.** A browser may send only 1000 and 3000 to 4999. `close(code)` with any other code
 *   (1001, for instance) does not throw: it closes without a code, which the server sees as 1005. `onClose`
 *   always reports the code of the close event the browser gives: 1006 when the connection dropped, and
 *   whatever the server sent (or 1005) when it closed.
 * - **Errors.** The browser's `error` event carries nothing useful and is always followed by `close`, so only
 *   `close` is reported.
 *
 * @example
 * ```ts
 * const transport = await WebSocketTransport.connect('ws://localhost:3000/ws');
 * transport.onMessage((frame) => console.log(frame));
 * transport.onClose((code) => console.log('closed', code));
 * transport.send(JSON.stringify({ type: 'ready' }));
 * ```
 */
export class WebSocketTransport implements Transport {
  readonly #socket: WebSocket;
  #messageHandler: ((message: string) => void) | undefined;
  #closeHandler: ((code: number) => void) | undefined;
  #closeCode: number | undefined;
  readonly #kept: string[] = [];

  /**
   * Wraps a `WebSocket` that is already open and starts listening to it. Most callers want
   * {@link WebSocketTransport.connect}.
   *
   * @param socket - A socket whose `readyState` is `OPEN`.
   * @throws RangeError if the socket is not open.
   */
  constructor(socket: WebSocket) {
    if (socket.readyState !== WebSocket.OPEN) {
      throw new RangeError('socket must be open');
    }
    this.#socket = socket;
    socket.addEventListener('message', (event: MessageEvent) => {
      if (typeof event.data !== 'string') {
        socket.close(UNSUPPORTED_DATA_CODE);
        return;
      }
      this.#receive(event.data);
    });
    socket.addEventListener('close', (event: CloseEvent) => this.#announceClose(event.code));
  }

  /**
   * Opens a connection and resolves with its transport once it is up.
   *
   * @param url - A `ws://` or `wss://` address (`http://` and `https://` work too, as the WebSocket standard says).
   * @returns The open transport.
   * @throws Error with a message that a screen can show: the address is not a valid WebSocket address, or
   * the connection could not be made (nothing listening, refused, closed during the handshake).
   */
  static connect(url: string): Promise<WebSocketTransport> {
    return new Promise((resolve, reject) => {
      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch (cause) {
        reject(new Error('not a valid server address', { cause }));
        return;
      }
      socket.addEventListener('open', () => resolve(new WebSocketTransport(socket)), {
        once: true,
      });
      // After a failed handshake the browser reports `error` and then `close`; the first one settles the
      // promise and the second is a no-op. After `open` neither can reject, because the promise is settled.
      const failed = (): void => reject(new Error('could not connect to the server'));
      socket.addEventListener('error', failed, { once: true });
      socket.addEventListener('close', failed, { once: true });
    });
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
    this.#socket.send(message);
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
   * @param code - The close code, 1000 when omitted. A code that a browser cannot send closes without one
   * (see the class description).
   */
  close(code = 1000): void {
    if (!this.isOpen) return;
    if (canBeSentByBrowser(code)) this.#socket.close(code);
    else this.#socket.close();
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
