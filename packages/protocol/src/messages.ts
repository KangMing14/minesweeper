import { z } from 'zod';
import type { DeltaEvent } from './types.js';
import { MAX_CELLS } from './limits.js';
import {
  BoardConfigSchema,
  CellIndexSchema,
  FinishedGameViewSchema,
  LiveGameViewSchema,
  MillisecondsSchema,
  PlayerActionSchema,
} from './schemas.js';

// Message vocabulary of M5 (docs/milestones/M5-first-networked-race.md): the field names are canonical.
// Every object is strict, so a field nobody planned for is an error and not a quiet leak.

const token = z.string().min(1).max(128);
const shortText = z.string().min(1).max(64);
const serverTime = z.number().min(0);

/**
 * One engine event as it may travel in a `delta`. It is the engine's `GameEvent` with one difference: the
 * `gameLost` variant has no `mineIndex`. A player's own game over is earlier than the match result, so a
 * `delta` must not name a mine (D-14, ADR-010; after a losing chord the engine's `mineIndex` is a mine the
 * player did not click). The mine layout appears only in `result`.
 *
 * @example
 * ```ts
 * const event = DeltaEventSchema.parse({ type: 'gameLost', t: 4210 }); // { type: 'gameLost', t: 4210 }
 * ```
 */
export const DeltaEventSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('cellsRevealed'),
    cells: z
      .array(z.strictObject({ index: CellIndexSchema, value: z.int().min(0).max(8) }))
      .max(MAX_CELLS),
  }),
  z.strictObject({ type: z.literal('flagToggled'), index: CellIndexSchema, flagged: z.boolean() }),
  z.strictObject({ type: z.literal('gameWon'), t: MillisecondsSchema }),
  z.strictObject({ type: z.literal('gameLost'), t: MillisecondsSchema }),
]) as unknown as z.ZodType<DeltaEvent>;

/**
 * Every message a client may send: `hello`, `create`, `join`, `ready` and `cmd`, a discriminated union on
 * `type`. Frames are limited to `MAX_CLIENT_FRAME_BYTES`.
 *
 * @example
 * ```ts
 * const message = decodeMessage(frame, ClientMessageSchema);
 * if (!(message instanceof ProtocolError) && message.type === 'cmd') apply(message.seq, message.action);
 * ```
 */
export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('hello'),
    protocol: z.int().min(0),
    resumeToken: token.optional(),
  }),
  z.strictObject({
    type: z.literal('create'),
    modeId: z.enum(['race', 'time-attack']),
    preset: shortText,
  }),
  z.strictObject({ type: z.literal('join'), code: shortText }),
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({ type: z.literal('cmd'), seq: z.int().min(0), action: PlayerActionSchema }),
]);

const PlayerResultSchema = z.strictObject({
  outcome: z.enum(['won', 'lost', 'forfeit']),
  timeMs: MillisecondsSchema.nullable(),
  safeCellsRevealed: z.int().min(0).max(MAX_CELLS),
  threeBV: z.int().min(0).max(MAX_CELLS),
});

const MatchOutcomeSchema = z.strictObject({
  winnerIndex: z.union([z.literal(0), z.literal(1), z.null()]),
  reason: z.enum(['faster', 'opponent-dnf', 'progress', 'tie', 'forfeit']),
});

/**
 * Every message a server may send: `welcome`, `lobby`, `countdown`, `started`, `delta`, `opponentProgress`,
 * `result` and `error`, a discriminated union on `type`.
 *
 * @remarks D-14 (ADR-010, ADR-017, ADR-018) is built into the shapes. `started` carries a live view, which
 * has no layout. `delta` carries `DeltaEvent`s, which have no mine index, and has no view. `opponentProgress`
 * is a count. `result` is the one frame that carries layout-derived data: the `threeBV` of each
 * `PlayerResult` and the recipient's finished view with `exposedMines` and `explodedMine`; the server sends
 * it only when the match has ended, for both players at once.
 *
 * @example
 * ```ts
 * const message = decodeMessage(frame, ServerMessageSchema);
 * if (!(message instanceof ProtocolError) && message.type === 'result') show(message.view.exposedMines);
 * ```
 */
export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('welcome'),
    playerId: shortText,
    resumeToken: token,
    serverTimeMs: serverTime,
  }),
  z.strictObject({
    type: z.literal('lobby'),
    code: shortText,
    players: z.array(z.strictObject({ id: shortText, ready: z.boolean() })).max(2),
  }),
  z.strictObject({ type: z.literal('countdown'), startsAtServerMs: serverTime }),
  z
    .strictObject({
      type: z.literal('started'),
      config: BoardConfigSchema,
      startedAtServerMs: serverTime,
      view: LiveGameViewSchema,
    })
    .refine((m) => m.view.width === m.config.width && m.view.height === m.config.height, {
      error: 'view must have the size of config',
      path: ['view'],
    }),
  z.strictObject({
    type: z.literal('delta'),
    ackSeq: z.int().min(0),
    events: z.array(DeltaEventSchema).max(16),
    tMs: MillisecondsSchema,
  }),
  z.strictObject({ type: z.literal('opponentProgress'), revealed: z.int().min(0).max(MAX_CELLS) }),
  z
    .strictObject({
      type: z.literal('result'),
      outcome: MatchOutcomeSchema,
      results: z.array(PlayerResultSchema).min(1).max(2),
      view: FinishedGameViewSchema,
    })
    .refine((m) => m.outcome.winnerIndex === null || m.outcome.winnerIndex < m.results.length, {
      error: 'winnerIndex must point at one of the results',
      path: ['outcome', 'winnerIndex'],
    }),
  z.strictObject({
    type: z.literal('error'),
    code: shortText,
    message: z.string().min(1).max(500),
  }),
]);

/**
 * A message a client may send, as validated by `ClientMessageSchema`.
 *
 * @example
 * ```ts
 * const ready: ClientMessage = { type: 'ready' };
 * ```
 */
export type ClientMessage = z.output<typeof ClientMessageSchema>;

/**
 * A message a server may send, as validated by `ServerMessageSchema`.
 *
 * @example
 * ```ts
 * const progress: ServerMessage = { type: 'opponentProgress', revealed: 14 };
 * ```
 */
export type ServerMessage = z.output<typeof ServerMessageSchema>;
