/**
 * One end of a text-frame connection between a client and the server: the seam under `RemoteSession` and
 * the server's match code (ADR-001, ADR-004). The browser, the server and the tests each supply their own
 * implementation, so nothing above this interface knows whether a socket exists.
 *
 * @remarks The contract is the same for every implementation:
 *
 * - **Text only.** A frame is a string; encoding and validation belong to `encodeMessage` and
 *   `decodeMessage`. A transport never parses a frame.
 * - **Order.** Frames reach the other end in the order they were sent. Nothing is promised about timing.
 * - **One handler per event.** `onMessage` and `onClose` each keep one handler, and a second call replaces
 *   the first. Frames that arrive before a message handler exists are kept and handed over, in order, when
 *   it is set. A close that happened before a close handler existed is reported to it at once.
 * - **Close.** `close(code)` ends the connection for both ends. `onClose` is called once per handler, with
 *   the WebSocket close code (1000 normal, 1001 going away, 1006 abnormal, 3000 to 4999 for applications).
 *   `isOpen` is false from the moment the connection is closing, before `onClose` is called.
 * - **Sending after close is ignored.** `send` on a transport that is not open does nothing and does not
 *   throw: a connection can close between the moment a caller checks and the moment it sends, so a throw
 *   would only move the same race into every caller. Check `isOpen` or listen to `onClose` to know.
 * - **Handlers must not throw.** An exception in a handler is a bug of the handler; what happens to it
 *   (it may come out of the other side's `send`) is not part of the contract.
 *
 * @example
 * ```ts
 * const [client, server] = InMemoryTransport.pair();
 * server.onMessage((frame) => server.send(frame.toUpperCase()));
 * client.onMessage((frame) => console.log(frame)); // 'PING'
 * client.send('ping');
 * ```
 */
export interface Transport {
  /**
   * Sends one text frame. Does nothing, and does not throw, when the transport is not open.
   *
   * @param message - The frame, usually the output of `encodeMessage`.
   */
  send(message: string): void;

  /**
   * Sets the function that receives every frame from the other end, replacing an earlier one. Frames kept
   * from before this call are handed to it first, in order.
   *
   * @param handler - Called once per frame.
   */
  onMessage(handler: (message: string) => void): void;

  /**
   * Sets the function that is told when the connection has closed, replacing an earlier one. If the
   * connection has already closed, it is called at once.
   *
   * @param handler - Called with the close code.
   */
  onClose(handler: (code: number) => void): void;

  /**
   * Closes the connection for both ends. Does nothing if it is already closing or closed.
   *
   * @param code - The close code, 1000 (normal) when omitted. Implementations over a real socket accept
   * only the codes that socket accepts (see each implementation).
   */
  close(code?: number): void;

  /** True while the connection can carry frames; false once it is closing or closed. */
  readonly isOpen: boolean;
}
