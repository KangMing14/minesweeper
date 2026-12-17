// The connection layer (M5-T05): turns the frames of one connection into calls on `MatchManager` and `Match`,
// and the match's events into frames. It owns no game rule. The sequence of a connection is
// `hello` (welcome), then `create` or `join`, then `ready`, then `cmd`; everything else is refused with an
// `error` frame and the connection stays open.
import { randomBytes, randomUUID } from 'node:crypto';
import type { Transport } from '@minesweeper/protocol';
import {
  ClientMessageSchema,
  PROTOCOL_VERSION,
  ProtocolError,
  decodeMessage,
} from '@minesweeper/protocol';
import type { ClientMessage } from '@minesweeper/protocol';
import type { ConnectionContext, ConnectionHandler } from '../app.js';
import { protocolErrorFrame } from './client-errors.js';
import type { ServerClock } from './clock.js';
import { handleCommand } from './command-handler.js';
import { MatchError } from './errors.js';
import type { Match } from './match.js';
import type { MatchManager } from './match-manager.js';
import { MatchRoom, Peer } from './room.js';
import type { Seat } from './room.js';

/** What the connection layer needs. */
export interface ConnectionHandlerOptions {
  /** Makes and finds the matches. */
  readonly manager: MatchManager;
  /** The server's clock; `welcome` tells the client its reading so that it can estimate the offset. */
  readonly clock: ServerClock;
  /** A new player id. The default is a random UUID. */
  readonly newId?: () => string;
  /** A new resume token. The default is 24 random bytes in hex. M6-T02 gives it a meaning; today it is only issued. */
  readonly newToken?: () => string;
}

const INTERNAL_ERROR = 1011;
const POLICY_VIOLATION = 1008;

type Of<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;

/**
 * Makes the handler to give to `createApp({ onConnection })`.
 *
 * Every inbound frame is decoded against `ClientMessageSchema` (size and shape) before anything else looks at
 * it; a frame that does not decode is answered with an `error` and the connection survives. The text of a frame
 * is never logged, and neither is the text of an internal exception: a client gets a code and a fixed sentence.
 * A fault in the handler closes that one connection with 1011 and nothing else.
 *
 * In M5 a connection that drops leaves its seat as it is (the match goes on, and the player has no way back):
 * the grace period, the forfeit and the resume are M6.
 *
 * @param options - See `ConnectionHandlerOptions`.
 * @returns The handler.
 * @example
 * ```ts
 * const app = createApp({ config, onConnection: createConnectionHandler({ manager, clock }) });
 * ```
 */
export function createConnectionHandler(options: ConnectionHandlerOptions): ConnectionHandler {
  const { manager, clock } = options;
  const newId = options.newId ?? ((): string => randomUUID());
  const newToken = options.newToken ?? ((): string => randomBytes(24).toString('hex'));
  const rooms = new WeakMap<Match, MatchRoom>();

  const roomFor = (match: Match): MatchRoom => {
    let room = rooms.get(match);
    if (room === undefined) {
      room = new MatchRoom(match);
      rooms.set(match, room);
    }
    return room;
  };

  return (transport: Transport, context: ConnectionContext): void => {
    const { log } = context;
    const peer = new Peer(transport, log);
    let playerId: string | undefined;
    let seat: Seat | undefined;
    let room: MatchRoom | undefined;

    const inLiveMatch = (): boolean => room !== undefined && room.match.state !== 'finished';

    const enter = (match: Match): void => {
      if (playerId === undefined) return;
      room = roomFor(match);
      seat = room.seat(playerId, peer);
      // Everyone already seated heard the lobby change when this player joined; this player gets it now.
      peer.send(room.lobbyFrame());
    };

    const onHello = (message: Of<'hello'>): void => {
      if (playerId !== undefined) {
        peer.sendError('already-greeted');
        return;
      }
      if (message.protocol !== PROTOCOL_VERSION) {
        peer.sendError('protocol-mismatch');
        transport.close(POLICY_VIOLATION);
        return;
      }
      playerId = newId();
      // A resume token in the message is ignored: resuming is M6-T02.
      peer.send({
        type: 'welcome',
        playerId,
        resumeToken: newToken(),
        serverTimeMs: clock.nowMs(),
      });
    };

    const onCreate = (message: Of<'create'>): void => {
      if (playerId === undefined) return;
      if (inLiveMatch()) {
        peer.sendError('already-in-match');
        return;
      }
      const match = manager.create(message.modeId, message.preset);
      try {
        manager.join(match.code, { id: playerId });
      } catch (error) {
        manager.remove(match.code);
        throw error;
      }
      enter(match);
    };

    const onJoin = (message: Of<'join'>): void => {
      if (playerId === undefined) return;
      if (inLiveMatch()) {
        peer.sendError('already-in-match');
        return;
      }
      enter(manager.join(message.code, { id: playerId }));
    };

    const onReady = (): void => {
      if (seat === undefined || room === undefined) {
        peer.sendError('not-in-match');
        return;
      }
      room.match.ready(seat.id);
    };

    const onCmd = (message: Of<'cmd'>): void => {
      if (seat === undefined || room === undefined) {
        peer.sendError('not-in-match');
        return;
      }
      handleCommand(room, seat, message);
    };

    const dispatch = (message: ClientMessage): void => {
      if (message.type === 'hello') {
        onHello(message);
        return;
      }
      if (playerId === undefined) {
        peer.sendError('hello-required');
        return;
      }
      switch (message.type) {
        case 'create':
          onCreate(message);
          break;
        case 'join':
          onJoin(message);
          break;
        case 'ready':
          onReady();
          break;
        case 'cmd':
          onCmd(message);
          break;
      }
    };

    transport.onMessage((frame) => {
      const decoded = decodeMessage(frame, ClientMessageSchema);
      if (decoded instanceof ProtocolError) {
        log.debug({ code: decoded.code }, 'frame refused');
        peer.send(protocolErrorFrame(decoded.code, decoded.reason));
        return;
      }
      try {
        dispatch(decoded);
      } catch (error) {
        if (error instanceof MatchError) {
          log.debug({ code: error.code, type: decoded.type }, 'request refused');
          peer.sendError(error.code);
          return;
        }
        log.error({ err: error, type: decoded.type }, 'connection handler failed');
        transport.close(INTERNAL_ERROR);
      }
    });
  };
}
