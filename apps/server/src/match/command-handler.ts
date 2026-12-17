// Authoritative handling of one `cmd` frame (M5-T05). The client says what it wants to do and in which order;
// the server decides everything else: whether the match is playing, whether the number is the next one, the
// time of the command, what the game does with it, and what each player may be told (D-14, ADR-010).
import type { ClientMessage } from '@minesweeper/protocol';
import { MatchError } from './errors.js';
import type { MatchRoom, Seat } from './room.js';

/** The `cmd` message, as the schema types it. */
export type CommandMessage = Extract<ClientMessage, { type: 'cmd' }>;

/**
 * Handles one command from a seated player.
 *
 * The order of the checks is fixed. (1) The match must be playing, so a command before the start or after the
 * end is refused whatever its number. (2) `seq` must be at least 1. (3) A `seq` that is not above the last one
 * is a duplicate: it is acknowledged again, with the latest acknowledged number, and changes nothing. (4) A
 * `seq` that skips a number is refused. (5) The match applies the command, stamping its own `t` (the client
 * has no way to give one) and refusing what the game must not do. A refused command does not use up its number.
 *
 * What is sent: the actor gets a `delta` (the engine's events with no mine index, the acknowledged `seq` and
 * the server time of the command); the opponent gets `opponentProgress`, a count and nothing else, and only
 * when the count changed; and if the command ended the match, both get the `result`, after those.
 *
 * @param room - The room of the match.
 * @param seat - The player who sent the command.
 * @param message - The decoded command.
 * @example
 * ```ts
 * handleCommand(room, seat, { type: 'cmd', seq: 1, action: { type: 'reveal', index: 40 } });
 * ```
 */
export function handleCommand(room: MatchRoom, seat: Seat, message: CommandMessage): void {
  const { match } = room;
  if (match.state !== 'playing') {
    seat.peer.sendError('illegal-state');
    return;
  }
  const { seq, action } = message;
  if (seq < 1) {
    seat.peer.sendError('bad-sequence');
    return;
  }
  if (seq <= seat.lastSeq) {
    seat.peer.send({ type: 'delta', ackSeq: seat.lastSeq, events: [], tMs: seat.lastT });
    return;
  }
  if (seq !== seat.lastSeq + 1) {
    seat.peer.sendError('bad-sequence');
    return;
  }

  let outcome;
  try {
    outcome = room.during(() => match.apply(seat.id, action));
  } catch (error) {
    if (error instanceof MatchError) {
      seat.peer.sendError(error.code);
      return;
    }
    // A fault after the match has already ended must not leave both players without their result.
    room.flushResult();
    throw error;
  }

  seat.lastSeq = seq;
  seat.lastT = outcome.t;
  seat.peer.send({ type: 'delta', ackSeq: seq, events: [...outcome.events], tMs: outcome.t });
  const opponent = room.opponentOf(seat.id);
  if (opponent !== undefined && outcome.progress !== seat.lastProgress) {
    seat.lastProgress = outcome.progress;
    opponent.peer.send({ type: 'opponentProgress', revealed: outcome.progress });
  }
  room.flushResult();
}
