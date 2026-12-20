import { MAX_REPLAY_COMMANDS, safeCellCount } from '@minesweeper/engine';
import type { BoardConfig, Clock, GameResult, GameView, ReplayLog } from '@minesweeper/engine';
import {
  ProtocolError,
  ServerMessageSchema,
  decodeMessage,
  encodeMessage,
} from '@minesweeper/protocol';
import type { ServerMessage, Transport } from '@minesweeper/protocol';
import type { GameSession, PlayerAction, SessionEvent, SessionListener } from './GameSession.js';
import { summarizeRoundTrips } from './roundTrip.js';
import type { RoundTripSummary } from './roundTrip.js';
import { ViewMirror } from './ViewMirror.js';

type ResultMessage = Extract<ServerMessage, { type: 'result' }>;

/**
 * What the code around a `RemoteSession` is told when something goes wrong.
 *
 * @remarks `code` is a server `error` code (`bad-sequence`, `run-over`, `illegal-state`, ...), a protocol error
 * code for a frame that could not be read (`invalid-json`, `schema`, ...), `connection-closed`, or
 * `listener-failed` for a subscriber that threw.
 *
 * @example
 * ```ts
 * session.onError(({ code, message }) => showBanner(`${code}: ${message}`));
 * ```
 */
export interface SessionError {
  readonly code: string;
  readonly message: string;
}

/**
 * The match result that the server sent when the match ended, for the code around a session (a result screen).
 *
 * @remarks `outcome`, `results` and `view` are the `result` frame's. `you` is this player's position in
 * `results` and in `outcome.winnerIndex` (join order, which is the order of `lobby.players`), or `undefined`
 * when it could not be worked out.
 *
 * @example
 * ```ts
 * const match = session.matchResult();
 * if (match !== undefined) console.log(match.outcome.winnerIndex === match.you ? 'You won' : 'You lost');
 * ```
 */
export interface RemoteMatchResult {
  readonly outcome: ResultMessage['outcome'];
  readonly results: ResultMessage['results'];
  readonly view: ResultMessage['view'];
  readonly you: 0 | 1 | undefined;
}

/**
 * A `GameSession` for a race on a server (ADR-004, ADR-003): it sends the player's commands as `cmd` frames
 * over a `Transport` and shows what the server answers. The UI cannot tell it from a `LocalSession`.
 *
 * @remarks
 * **Who does what.** The session listens from `start()` and handles every server frame. It does not send
 * `hello`, `create`, `join` or `ready`: the lobby (M5-T07) does that on the same transport, and watches the
 * answers through `onServerMessage`, because a transport has one message handler and this session owns it.
 * Frames that arrive before `start()` are kept by the transport and handled then.
 *
 * **Commands.** `dispatch` numbers each command from 1, sends it at once and does not wait for an answer
 * (pipelining). The session never sends a time: the server stamps `t` on receipt. A command is ignored
 * before `started`, after the player's own game ends, after the match ends, when the game is stuck, after a
 * sequence or command error (later commands would be refused too), and after `dispose`. An index outside
 * the board throws `RangeError` while the session could still send it, as `LocalSession` does.
 *
 * **What the player sees.** `view()` is the `ViewMirror`: the opening of `started`, then each `delta`'s
 * events. A flag shows at once and is reconciled when the server answers. A duplicate or old
 * acknowledgement, and one for a command that was never sent, is ignored. The board has no mine position
 * until the `result` frame, which carries the finished view with `exposedMines` and `explodedMine`; `view()`
 * then returns it unchanged (D-14, ADR-017, ADR-018). A game of one's own that ends earlier (a mine, a win)
 * is announced by `gameLost` or `gameWon` with no mine index and shows no layout.
 *
 * **The end.** `result()` is a `GameResult` only after the `result` frame and only for a player whose own
 * game ended (a win, or a mine): the numbers that depend on the layout (`threeBV`) arrive in that frame
 * and not before. A player who was cut off by the other player's win has a game that is still `playing`
 * and gets no `GameResult`; the match result is in `matchResult()`, and `onMatchEnd` calls back when it
 * arrives. The `result` frame is not a game event, so it announces nothing to `subscribe`rs.
 *
 * **Time.** `elapsedMs()` is the estimated time on the server's clock minus the start signal, so it stops
 * at the server's time of the move that ended the player's own game, and at the arrival of the result for a
 * player who was cut off. The offset comes from `welcome.serverTimeMs` (latency is not subtracted).
 *
 * **Replay log.** `replayLog()` is always `undefined`: a log needs the seed, which rebuilds the whole
 * layout, and the server never sends it to a client (D-14).
 *
 * @example
 * ```ts
 * const session = new RemoteSession(transport, new SystemClock());
 * session.onError((error) => console.warn(error.code));
 * session.start(); // from here the session handles every server frame
 * transport.send(encodeMessage({ type: 'hello', protocol: PROTOCOL_VERSION }));
 * // ... create or join, ready; then, after `started`:
 * session.dispatch({ type: 'reveal', index: 40 });
 * session.dispose();
 * ```
 */
export class RemoteSession implements GameSession {
  readonly #transport: Transport;
  readonly #clock: Clock;

  #listening = false;
  #disposed = false;
  #listeners: SessionListener[] = [];
  #errorListeners: ((error: SessionError) => void)[] = [];
  #tapListeners: ((message: ServerMessage) => void)[] = [];
  #endListeners: ((match: RemoteMatchResult) => void)[] = [];

  #playerId: string | undefined;
  #lobbyIds: string[] = [];
  /** `serverNow - clock.nowMs()`; undefined until `welcome` or `started` gives one. */
  #offset: number | undefined;
  #config: BoardConfig | undefined;
  #startedAtServerMs = 0;
  #mirror: ViewMirror | undefined;

  #seq = 0;
  #lastAck = 0;
  #accepted = 0;
  #halted = false;
  #stuck = false;
  #ownEnded = false;
  #matchEnded = false;
  #frozenMs: number | undefined;
  #opponentRevealed = 0;
  /** `clock.nowMs()` at the dispatch of each command that has not been acknowledged yet, by `seq`. */
  #sentAt = new Map<number, number>();
  /** Milliseconds from a command's dispatch to the `delta` that acknowledged it (M5-T08). */
  #roundTrips: number[] = [];
  #match: RemoteMatchResult | undefined;
  #gameResult: GameResult | undefined;

  /**
   * @param transport - An open connection to the server. The session takes over its message and close handlers.
   * @param clock - Where the session reads time from. `SystemClock` in the app, a fake in tests.
   */
  constructor(transport: Transport, clock: Clock) {
    this.#transport = transport;
    this.#clock = clock;
  }

  /** Starts listening to the transport. Does nothing if the session already listens or was disposed. */
  start(): void {
    if (this.#disposed || this.#listening) return;
    this.#listening = true;
    this.#transport.onMessage((raw) => this.#onFrame(raw));
    this.#transport.onClose((code) => this.#onClose(code));
  }

  /** See `GameSession.dispatch`. */
  dispatch(action: PlayerAction): void {
    const mirror = this.#mirror;
    const config = this.#config;
    if (this.#disposed || mirror === undefined || config === undefined) return;
    if (this.#halted || this.#ownEnded || this.#matchEnded || this.isStuck()) return;
    if (mirror.view().status === 'won' || mirror.view().status === 'lost') return;
    if (
      !Number.isInteger(action.index) ||
      action.index < 0 ||
      action.index >= config.width * config.height
    ) {
      throw new RangeError(`index ${String(action.index)} is outside the board`);
    }
    if (!this.#transport.isOpen) return;

    this.#seq += 1;
    const seq = this.#seq;
    // The flag is registered before the frame is sent: a transport may answer inside `send`, and the
    // acknowledgement must find the flag that it answers.
    const local = action.type === 'flag' ? mirror.flagLocally(seq, action.index) : undefined;
    // Stamped before the send too, for the same reason: a synchronous transport answers inside `send`.
    this.#sentAt.set(seq, this.#clock.nowMs());
    this.#transport.send(
      encodeMessage({ type: 'cmd', seq, action: { type: action.type, index: action.index } }),
    );
    if (local !== undefined) this.#emit(local);
  }

  /** See `GameSession.subscribe`. After `dispose()` nothing is registered and the returned function is a no-op. */
  subscribe(listener: SessionListener): () => void {
    if (this.#disposed) return () => undefined;
    this.#listeners.push(listener);
    return () => {
      this.#listeners = this.#listeners.filter((candidate) => candidate !== listener);
    };
  }

  /** See `GameSession.view`. Throws before `started`. A disposed session still shows its last view. */
  view(): GameView {
    if (this.#mirror === undefined) {
      throw new Error(
        'RemoteSession.view() was called before the match started: there is no board yet.',
      );
    }
    return this.#mirror.view();
  }

  /** See `GameSession.elapsedMs`. 0 before `started`. */
  elapsedMs(): number {
    if (this.#mirror === undefined) return 0;
    if (this.#frozenMs !== undefined) return this.#frozenMs;
    return this.#sinceStart();
  }

  /** See `GameSession.result`. Defined only after the `result` frame, and only for a won or lost game of one's own. */
  result(): GameResult | undefined {
    return this.#gameResult;
  }

  /** See `GameSession.isStuck`. */
  isStuck(): boolean {
    if (this.#mirror === undefined || this.#ownEnded || this.#matchEnded) return false;
    return this.#stuck || this.#accepted >= MAX_REPLAY_COMMANDS;
  }

  /** See `GameSession.replayLog`. Always `undefined` for a remote game (see the class description). */
  replayLog(): ReplayLog | undefined {
    return undefined;
  }

  /** See `GameSession.dispose`. Closes the transport and drops every listener. Safe to call twice. */
  dispose(): void {
    if (this.#disposed) return;
    if (this.#mirror !== undefined && this.#frozenMs === undefined)
      this.#frozenMs = this.elapsedMs();
    this.#disposed = true;
    this.#listeners = [];
    this.#errorListeners = [];
    this.#tapListeners = [];
    this.#endListeners = [];
    this.#transport.close(1000);
  }

  /**
   * Calls `listener` when something goes wrong: an `error` frame, a frame that cannot be read, a closed
   * connection, a subscriber that threw. Returns a function that stops the calls.
   */
  onError(listener: (error: SessionError) => void): () => void {
    this.#errorListeners.push(listener);
    return () => {
      this.#errorListeners = this.#errorListeners.filter((candidate) => candidate !== listener);
    };
  }

  /**
   * Calls `listener` with every server message that was read, in order, before the session handles it. The
   * lobby watches `welcome`, `lobby` and `countdown` this way. Returns a function that stops the calls.
   */
  onServerMessage(listener: (message: ServerMessage) => void): () => void {
    this.#tapListeners.push(listener);
    return () => {
      this.#tapListeners = this.#tapListeners.filter((candidate) => candidate !== listener);
    };
  }

  /** Calls `listener` once the `result` frame has been handled. Returns a function that stops the calls. */
  onMatchEnd(listener: (match: RemoteMatchResult) => void): () => void {
    this.#endListeners.push(listener);
    return () => {
      this.#endListeners = this.#endListeners.filter((candidate) => candidate !== listener);
    };
  }

  /**
   * How long each acknowledged command took, in milliseconds, in the order the server answered: from the call
   * of `dispatch` to the arrival of the `delta` that acknowledges it, both read from the session's clock.
   * Class-only, like `onMatchEnd` (M5-T08). A new array on every call.
   */
  roundTripSamplesMs(): readonly number[] {
    return [...this.#roundTrips];
  }

  /** The median, the 95th percentile and the slowest of `roundTripSamplesMs()`, or `undefined` before any. */
  roundTrip(): RoundTripSummary | undefined {
    return summarizeRoundTrips(this.#roundTrips);
  }

  /** The match result, or `undefined` until the server has sent it. */
  matchResult(): RemoteMatchResult | undefined {
    return this.#match;
  }

  /** How many safe cells the opponent has revealed, from the last `opponentProgress` (0 before any). */
  opponentRevealed(): number {
    return this.#opponentRevealed;
  }

  #onFrame(raw: string): void {
    if (this.#disposed) return;
    const message = decodeMessage(raw, ServerMessageSchema);
    if (message instanceof ProtocolError) {
      this.#report({ code: message.code, message: message.reason });
      return;
    }
    for (const listener of [...this.#tapListeners]) {
      try {
        listener(message);
      } catch {
        // A tap that throws must not stop the session from handling the frame.
      }
    }
    switch (message.type) {
      case 'welcome':
        this.#playerId = message.playerId;
        this.#offset = message.serverTimeMs - this.#clock.nowMs();
        break;
      case 'lobby':
        this.#lobbyIds = message.players.map((player) => player.id);
        break;
      case 'started':
        this.#onStarted(message);
        break;
      case 'delta':
        this.#onDelta(message);
        break;
      case 'opponentProgress':
        this.#opponentRevealed = message.revealed;
        break;
      case 'result':
        this.#onResult(message);
        break;
      case 'error':
        this.#onServerError(message.code, message.message);
        break;
      case 'countdown':
        break;
    }
  }

  #onStarted(message: Extract<ServerMessage, { type: 'started' }>): void {
    if (this.#mirror !== undefined) return;
    this.#config = message.config;
    this.#startedAtServerMs = message.startedAtServerMs;
    // Without a `welcome` the start signal is the best reading of the server's clock: `started` is sent at it.
    this.#offset ??= message.startedAtServerMs - this.#clock.nowMs();
    this.#mirror = new ViewMirror(message.config, message.view);
    // A board that the opening already clears is won before any command (M2-T03): no event will say so.
    if (message.view.status === 'won' || message.view.status === 'lost') {
      this.#ownEnded = true;
      this.#frozenMs = 0;
    }
  }

  #onDelta(message: Extract<ServerMessage, { type: 'delta' }>): void {
    const mirror = this.#mirror;
    if (mirror === undefined || this.#matchEnded) return;
    // An acknowledgement is cumulative; a duplicate, an old one and one for a command never sent are ignored.
    if (message.ackSeq <= this.#lastAck || message.ackSeq > this.#seq) return;
    this.#lastAck = message.ackSeq;
    this.#measure(message.ackSeq);
    if (message.events.length > 0) this.#accepted += 1;
    const ending = message.events.some((e) => e.type === 'gameWon' || e.type === 'gameLost');
    if (ending) {
      this.#ownEnded = true;
      this.#frozenMs = message.tMs;
    }
    for (const event of mirror.apply(message.ackSeq, message.events)) this.#emit(event);
  }

  /** Takes the sample of the command that `ackSeq` acknowledges and forgets it and every earlier one. */
  #measure(ackSeq: number): void {
    const sentAt = this.#sentAt.get(ackSeq);
    if (sentAt !== undefined) this.#roundTrips.push(this.#clock.nowMs() - sentAt);
    for (const seq of this.#sentAt.keys()) {
      if (seq > ackSeq) break;
      this.#sentAt.delete(seq);
    }
  }

  #onResult(message: ResultMessage): void {
    if (this.#matchEnded) return;
    this.#matchEnded = true;
    if (this.#frozenMs === undefined && this.#mirror !== undefined)
      this.#frozenMs = this.#sinceStart();
    this.#mirror?.adopt(message.view);

    const ownIndex = this.#ownIndex(message.results.length);
    this.#match = {
      outcome: message.outcome,
      results: message.results,
      view: message.view,
      you: ownIndex,
    };
    this.#gameResult = this.#buildResult(
      ownIndex === undefined ? undefined : message.results[ownIndex],
    );
    for (const listener of [...this.#endListeners]) {
      try {
        listener(this.#match);
      } catch {
        // A listener that throws must not stop the others.
      }
    }
  }

  /** The player's position in the `result` frame: its place in the lobby, or 0 when it is alone. */
  #ownIndex(resultCount: number): 0 | 1 | undefined {
    const position = this.#playerId === undefined ? -1 : this.#lobbyIds.indexOf(this.#playerId);
    if (position === 0 || position === 1) return position;
    return resultCount === 1 ? 0 : undefined;
  }

  /** A `GameResult` for a player whose own game was won or lost, from the player's entry in `result`. */
  #buildResult(entry: ResultMessage['results'][number] | undefined): GameResult | undefined {
    const config = this.#config;
    if (entry === undefined || config === undefined) return undefined;
    if ((entry.outcome !== 'won' && entry.outcome !== 'lost') || entry.timeMs === null)
      return undefined;
    const { timeMs, threeBV } = entry;
    return Object.freeze({
      outcome: entry.outcome,
      timeMs,
      safeCellsRevealed: entry.safeCellsRevealed,
      totalSafeCells: safeCellCount(config),
      effectiveCommands: this.#accepted,
      threeBV,
      // One division of two whole numbers, as the engine does, so it equals the local game's number.
      threeBVPerSecond: timeMs === 0 ? 0 : (threeBV * 1000) / timeMs,
    });
  }

  #onServerError(code: string, message: string): void {
    // Commands behind a refused one would be refused too (the server does not use up the number).
    if (code === 'bad-sequence' || code === 'bad-command') this.#halted = true;
    // The server says the player's run cannot take another command although the game has not ended: stuck.
    if (code === 'run-over' && !this.#ownEnded && !this.#matchEnded) this.#stuck = true;
    this.#report({ code, message });
  }

  #onClose(code: number): void {
    if (this.#disposed) return;
    this.#report({
      code: 'connection-closed',
      message: `The connection to the server closed (code ${code}).`,
    });
  }

  /** The estimated server time minus the start signal, in whole milliseconds, never below 0. */
  #sinceStart(): number {
    if (this.#offset === undefined) return 0;
    const raw = Math.round(this.#clock.nowMs() + this.#offset - this.#startedAtServerMs);
    return Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
  }

  /** Gives one event to every subscriber. A subscriber that throws is reported; the others still hear it. */
  #emit(event: SessionEvent): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(event);
      } catch (error) {
        const text = error instanceof Error ? error.message : 'A subscriber threw.';
        this.#report({ code: 'listener-failed', message: text });
      }
    }
  }

  #report(error: SessionError): void {
    for (const listener of [...this.#errorListeners]) {
      try {
        listener(error);
      } catch {
        // An error listener that throws has nowhere left to report to.
      }
    }
  }
}
