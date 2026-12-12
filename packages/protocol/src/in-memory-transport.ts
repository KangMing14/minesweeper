import type { Transport } from './transport.js';

/** How `InMemoryTransport.pair` hands a frame to the other end. */
type Delivery = 'sync' | 'microtask';

/**
 * A `Transport` that connects two ends inside one process, with no socket: the stand-in for the network in
 * tests of the server, `RemoteSession` and the lobby (ADR-004).
 *
 * @remarks Make a connected pair with `InMemoryTransport.pair()`; there is no public constructor. The
 * contract is that of {@link Transport}, with these details:
 *
 * - `delivery: 'sync'` (the default) calls the other end's handler before `send` returns, which is the
 *   easiest to script. `delivery: 'microtask'` queues the call, so the sender never runs inside the
 *   receiver's handler, as with a real connection. Both keep the order of everything one end sends.
 * - `close` marks **both** ends closed at once, then tells the closing end and the other end, once each.
 *   With microtask delivery the two events are queued behind the frames already sent, so a frame sent
 *   before `close` is delivered before the close is announced.
 * - Handler exceptions are not caught: with sync delivery one comes out of `send` (or `close`, after the
 *   other end has been told); with microtask delivery it is an unhandled rejection.
 *
 * `FaultyTransport` (M6-T05) will wrap a transport to add loss, delay and reordering; this class does none.
 *
 * @example
 * ```ts
 * const [client, server] = InMemoryTransport.pair({ delivery: 'microtask' });
 * const seen: string[] = [];
 * server.onMessage((frame) => seen.push(frame));
 * client.send('a');
 * client.send('b');
 * await Promise.resolve(); // let the queued deliveries run
 * console.log(seen); // ['a', 'b']
 * ```
 */
export class InMemoryTransport implements Transport {
  readonly #delivery: Delivery;
  #peer: InMemoryTransport | undefined;
  #open = true;
  #closeCode: number | undefined;
  #messageHandler: ((message: string) => void) | undefined;
  #closeHandler: ((code: number) => void) | undefined;
  readonly #kept: string[] = [];

  private constructor(delivery: Delivery) {
    this.#delivery = delivery;
  }

  /**
   * Makes two connected, open transports: what one sends, the other receives.
   *
   * @param options - `delivery` is `'sync'` (the default) or `'microtask'`; see the class description.
   * @returns The two ends, in an order that means nothing.
   */
  static pair(
    options: { readonly delivery?: 'sync' | 'microtask' } = {},
  ): [InMemoryTransport, InMemoryTransport] {
    const delivery = options.delivery ?? 'sync';
    const a = new InMemoryTransport(delivery);
    const b = new InMemoryTransport(delivery);
    a.#peer = b;
    b.#peer = a;
    return [a, b];
  }

  /** True while the connection can carry frames; false once it is closing or closed. */
  get isOpen(): boolean {
    return this.#open;
  }

  /**
   * Sends one text frame. Does nothing, and does not throw, when the transport is not open.
   *
   * @param message - The frame, usually the output of `encodeMessage`.
   */
  send(message: string): void {
    const peer = this.#peer;
    if (!this.#open || peer === undefined) return;
    this.#schedule(() => peer.#receive(message));
  }

  /**
   * Sets the function that receives every frame from the other end, replacing an earlier one. Frames kept
   * from before this call are handed to it first, in order.
   *
   * @param handler - Called once per frame.
   */
  onMessage(handler: (message: string) => void): void {
    this.#messageHandler = handler;
    // Re-read the handler on every step: the handler may replace itself or close the transport.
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
   * Closes the connection for both ends; does nothing if it is already closing or closed.
   *
   * @param code - The close code, 1000 when omitted. Both ends report it to `onClose`.
   */
  close(code = 1000): void {
    const peer = this.#peer;
    if (!this.#open || peer === undefined) return;
    this.#open = false;
    peer.#open = false;
    // Both ends must hear it even if the first handler throws (sync delivery); the first error is rethrown.
    let failure: { readonly error: unknown } | undefined;
    for (const end of [this, peer]) {
      try {
        this.#schedule(() => end.#announceClose(code));
      } catch (error) {
        failure ??= { error };
      }
    }
    if (failure !== undefined) throw failure.error;
  }

  /** Runs `task` now (sync delivery) or in the microtask queue, where tasks keep their order. */
  #schedule(task: () => void): void {
    if (this.#delivery === 'sync') task();
    else void Promise.resolve().then(task);
  }

  #receive(message: string): void {
    // No guard for "after the close": `send` ignores a closed transport, and a frame sent before `close`
    // is queued ahead of the announcement, so a frame can never arrive after it.
    if (this.#messageHandler === undefined) this.#kept.push(message);
    else this.#messageHandler(message);
  }

  #announceClose(code: number): void {
    // Once per end: `close` does nothing after the first call, so this runs once.
    this.#closeCode = code;
    this.#closeHandler?.(code);
  }
}
