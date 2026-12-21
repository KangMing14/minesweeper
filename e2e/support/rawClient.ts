// M5-T08 (CI fix). A bare WebSocket client for the specs that talk to the test server with no browser: it
// sends JSON objects, keeps every frame it receives, and waits for the next frame of a type. It uses Node's
// own `WebSocket` (no dependency) and sends no `Origin` header, which the server allows (M5-T03).

/** A frame of the protocol, as parsed JSON. */
export type Frame = Readonly<Record<string, unknown>> & { readonly type: string };

const WAIT_MS = 10_000;

/** One connection to the server. */
export class RawClient {
  readonly #socket: WebSocket;
  readonly #frames: Frame[] = [];
  #cursor = 0;
  #wake: (() => void) | undefined;

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.addEventListener('message', (event: MessageEvent) => {
      this.#frames.push(JSON.parse(String(event.data)) as Frame);
      this.#wake?.();
    });
    socket.addEventListener('close', () => this.#wake?.());
  }

  /**
   * Opens a connection.
   *
   * @param url - The `ws://` address of the server.
   * @returns The client, once the socket is open.
   */
  static connect(url: string): Promise<RawClient> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        reject(new Error(`no connection to ${url} within ${String(WAIT_MS)} ms`));
      }, WAIT_MS);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new RawClient(socket));
      });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`could not connect to ${url}`));
      });
    });
  }

  /** Sends one message, as JSON. */
  send(message: Readonly<Record<string, unknown>>): void {
    this.#socket.send(JSON.stringify(message));
  }

  /**
   * Waits for the next frame of a type that arrives after the last one this method returned; frames of other
   * types in between are skipped. An `error` frame fails the wait at once, with the server's own words.
   *
   * @param type - The frame type to wait for.
   * @param match - An optional further test of the frame.
   * @returns The frame.
   */
  async next(type: string, match?: (frame: Frame) => boolean): Promise<Frame> {
    const deadline = Date.now() + WAIT_MS;
    for (;;) {
      while (this.#cursor < this.#frames.length) {
        const frame = this.#frames[this.#cursor++] as Frame;
        if (frame.type === 'error' && type !== 'error') {
          throw new Error(`the server answered with an error: ${JSON.stringify(frame)}`);
        }
        if (frame.type === type && (match === undefined || match(frame))) return frame;
      }
      const left = deadline - Date.now();
      if (left <= 0 || this.#socket.readyState > 1) {
        throw new Error(
          `no "${type}" frame arrived (connection ${this.#socket.readyState > 1 ? 'closed' : 'open'})`,
        );
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.#wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  }

  /** Closes the connection. */
  close(): void {
    this.#socket.close();
  }
}
