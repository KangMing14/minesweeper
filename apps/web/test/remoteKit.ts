// Test kit for M5-T06: a stand-in for the race server. It plays one player's game with the real engine and
// answers `cmd` frames the way the server of M5-T05 does (a `delta` per command with the engine's events and
// no mine index, a re-acknowledgement of a duplicate, `bad-sequence` for a gap, a `result` at the end), so the
// session is tested against the real protocol schemas and the real rules, with no socket in between.
// It lives in the web tests because the web app may not import the server (ADR-001).
import { createGame } from '@minesweeper/engine';
import type { BoardConfig, Game, GameEvent, GameView } from '@minesweeper/engine';
import {
  ClientMessageSchema,
  decodeMessage,
  encodeMessage,
  ProtocolError,
} from '@minesweeper/protocol';
import type {
  ClientMessage,
  DeltaEvent,
  FinishedGameView,
  LiveGameView,
  ServerMessage,
  Transport,
} from '@minesweeper/protocol';

/** The engine's event without the mine index, as the server sends it. */
export function toDelta(event: GameEvent): DeltaEvent {
  if (event.type === 'gameLost') return { type: 'gameLost', t: event.t };
  return event;
}

/** The engine's view without the layout, as `started` carries it. */
export function liveViewOf(view: GameView): LiveGameView {
  return {
    width: view.width,
    height: view.height,
    status: view.status,
    cells: view.cells,
    revealedCount: view.revealedCount,
    flagCount: view.flagCount,
    minesRemaining: view.minesRemaining,
  };
}

/** What the stand-in server is told when it is made. */
export interface FakeServerOptions {
  readonly config: BoardConfig;
  readonly seed: number;
  /** The server's clock when `welcome` is sent. */
  readonly serverTimeMs?: number;
  /** The planned start signal. */
  readonly startedAtServerMs?: number;
  /** Keep commands until `flush()`, so a test can send several before any acknowledgement. */
  readonly hold?: boolean;
  /** Send `result` as soon as the player's own game ends. */
  readonly autoResult?: boolean;
}

type CommandMessage = Extract<ClientMessage, { type: 'cmd' }>;

/** One player's side of a server, over the server end of a transport pair. */
export class FakeRaceServer {
  readonly game: Game;
  readonly received: ClientMessage[] = [];
  /** The `t` that the next command gets; it grows by 10 ms per command. */
  serverT = 0;
  hold: boolean;
  autoResult: boolean;
  #lastSeq = 0;
  #queue: CommandMessage[] = [];

  constructor(
    readonly transport: Transport,
    readonly options: FakeServerOptions,
  ) {
    this.game = createGame(options.config, options.seed);
    this.hold = options.hold ?? false;
    this.autoResult = options.autoResult ?? false;
    transport.onMessage((raw) => {
      const message = decodeMessage(raw, ClientMessageSchema);
      if (message instanceof ProtocolError) throw new Error(`bad client frame: ${message.reason}`);
      this.received.push(message);
      if (message.type !== 'cmd') return;
      if (this.hold) this.#queue.push(message);
      else this.#handle(message);
    });
  }

  send(message: ServerMessage): void {
    this.transport.send(encodeMessage(message));
  }

  welcome(playerId = 'p1'): void {
    this.send({
      type: 'welcome',
      playerId,
      resumeToken: 'token',
      serverTimeMs: this.options.serverTimeMs ?? 5000,
    });
  }

  lobby(ids: readonly string[] = ['p1', 'p2']): void {
    this.send({
      type: 'lobby',
      code: 'ABC234',
      players: ids.map((id) => ({ id, ready: true })),
    });
  }

  countdown(): void {
    this.send({ type: 'countdown', startsAtServerMs: this.options.startedAtServerMs ?? 5100 });
  }

  /** Sends `started` with the live view of this player's game. */
  start(): void {
    this.send({
      type: 'started',
      config: this.options.config,
      startedAtServerMs: this.options.startedAtServerMs ?? 5100,
      view: liveViewOf(this.game.view()),
    });
  }

  /** Handles the commands that were held, in order. */
  flush(): void {
    const queued = this.#queue;
    this.#queue = [];
    for (const message of queued) this.#handle(message);
  }

  /** Sends the final `result` for this player's own, finished game (a solo-style result). */
  finish(): void {
    const record = this.game.result();
    if (record === undefined) throw new Error('the game has not ended');
    this.send({
      type: 'result',
      outcome:
        record.outcome === 'won'
          ? { winnerIndex: 0, reason: 'faster' }
          : { winnerIndex: null, reason: 'opponent-dnf' },
      results: [
        {
          outcome: record.outcome,
          timeMs: record.timeMs,
          safeCellsRevealed: record.safeCellsRevealed,
          threeBV: record.threeBV,
        },
      ],
      view: this.game.view() as FinishedGameView,
    });
  }

  #handle(message: CommandMessage): void {
    if (message.seq <= this.#lastSeq) {
      this.send({ type: 'delta', ackSeq: this.#lastSeq, events: [], tMs: this.serverT });
      return;
    }
    if (message.seq !== this.#lastSeq + 1) {
      this.send({ type: 'error', code: 'bad-sequence', message: 'That command is out of order.' });
      return;
    }
    this.#lastSeq = message.seq;
    const t = this.serverT;
    this.serverT += 10;
    const events = this.game.apply({ type: message.action.type, index: message.action.index, t });
    this.send({ type: 'delta', ackSeq: message.seq, events: events.map(toDelta), tMs: t });
    if (this.autoResult && this.game.result() !== undefined) this.finish();
  }
}
