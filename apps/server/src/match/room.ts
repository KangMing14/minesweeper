// One match as the connection layer sees it (M5-T05): who sits where, and how the match's events and the
// players' commands become frames. The match itself has no socket in it (M5-T04); this is the only place
// that decides which frame goes to whom, which is why the D-14 rules are applied here and tested here.
import { ProtocolError, encodeMessage } from '@minesweeper/protocol';
import type { ServerMessage, Transport } from '@minesweeper/protocol';
import type { MatchErrorCode } from './errors.js';
import type { ConnectionErrorCode } from './client-errors.js';
import { errorFrame } from './client-errors.js';
import type { Match } from './match.js';
import type { MatchEvent } from './types.js';

/** What the room needs of a logger. A pino logger has all of it. */
export interface RoomLog {
  debug(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

const INTERNAL_ERROR = 1011;

/** One connection's way of sending: validates every frame, and never throws. */
export class Peer {
  readonly transport: Transport;
  readonly #log: RoomLog;

  /** Wraps a transport. */
  constructor(transport: Transport, log: RoomLog) {
    this.transport = transport;
    this.#log = log;
  }

  /**
   * Sends one message. The message is checked against the server's schema first, so a frame that breaks the
   * mine-release shapes of D-14 is a bug that closes the connection (1011) and is never sent. A closed
   * connection is skipped: the close is the caller's news, not an error.
   */
  send(message: ServerMessage): void {
    if (!this.transport.isOpen) return;
    let frame: string;
    try {
      frame = encodeMessage(message);
    } catch (error) {
      const reason = error instanceof ProtocolError ? error.reason : 'not a protocol error';
      this.#log.error({ type: message.type, reason }, 'outbound frame failed validation');
      this.transport.close(INTERNAL_ERROR);
      return;
    }
    this.transport.send(frame);
  }

  /** Sends the `error` frame for a refusal. */
  sendError(code: MatchErrorCode | ConnectionErrorCode): void {
    this.send(errorFrame(code));
  }
}

/** A player's place in a room, with what the server remembers about their commands. */
export class Seat {
  readonly id: string;
  readonly peer: Peer;
  /** The `seq` of the last command that reached the match; commands are numbered from 1. */
  lastSeq = 0;
  /** The server time stamped on that command, for re-acknowledging a duplicate. */
  lastT = 0;
  /** The progress that the opponent was last told about this player. */
  lastProgress = 0;

  /** Makes a seat. */
  constructor(id: string, peer: Peer) {
    this.id = id;
    this.peer = peer;
  }
}

/**
 * The frames of one match. It listens to the match for what a timer or the end of the match changes (the lobby,
 * the countdown, the start, the result) and gives the command handler the other seat and a way to hold the
 * result until the ending command's own frames are out.
 */
export class MatchRoom {
  readonly match: Match;
  readonly #seats = new Map<string, Seat>();
  #inCommand = false;
  #resultPending = false;
  #resultSent = false;

  /** Starts listening to `match`. */
  constructor(match: Match) {
    this.match = match;
    match.subscribe((event) => {
      this.#onEvent(event);
    });
  }

  /** Seats a player who is already in the match. */
  seat(id: string, peer: Peer): Seat {
    const seat = new Seat(id, peer);
    this.#seats.set(id, seat);
    return seat;
  }

  /** The seat of the other player, if they have one. */
  opponentOf(id: string): Seat | undefined {
    for (const [other, seat] of this.#seats) if (other !== id) return seat;
    return undefined;
  }

  /** The `lobby` frame for the match as it is now. */
  lobbyFrame(): ServerMessage {
    return {
      type: 'lobby',
      code: this.match.code,
      players: this.match.players.map((p) => ({ id: p.id, ready: p.ready })),
    };
  }

  /**
   * Runs one command's call to the match. While it runs, a `finished` event is held back, so that the player
   * who made the ending command gets their `delta` before the `result`; `flushResult` lets it go.
   */
  during<T>(run: () => T): T {
    this.#inCommand = true;
    try {
      return run();
    } finally {
      this.#inCommand = false;
    }
  }

  /** Sends the `result` to both players if the match has ended and it has not been sent yet. */
  flushResult(): void {
    if (!this.#resultPending || this.#resultSent) return;
    this.#resultPending = false;
    this.#resultSent = true;
    const { outcome, results } = this.match.result;
    for (const seat of this.#seats.values()) {
      // The one place where the layout leaves the server: the match is over for both players (ADR-017).
      seat.peer.send({
        type: 'result',
        outcome,
        results: [...results],
        view: this.match.finalView(seat.id),
      });
    }
  }

  #onEvent(event: MatchEvent): void {
    switch (event.type) {
      case 'lobby':
        for (const seat of this.#seats.values()) seat.peer.send(this.lobbyFrame());
        break;
      case 'countdown':
        for (const seat of this.#seats.values()) {
          seat.peer.send({ type: 'countdown', startsAtServerMs: event.startsAtServerMs });
        }
        break;
      case 'started':
        for (const seat of this.#seats.values()) {
          seat.lastProgress = this.match.progressOf(seat.id);
          seat.peer.send({
            type: 'started',
            config: this.match.config,
            startedAtServerMs: event.startedAtServerMs,
            view: this.match.liveView(seat.id),
          });
        }
        break;
      case 'finished':
        this.#resultPending = true;
        if (!this.#inCommand) this.flushResult();
        break;
    }
  }
}
