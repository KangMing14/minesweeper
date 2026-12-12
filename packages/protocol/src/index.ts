// Public API of @minesweeper/protocol (M5-T01): the one message vocabulary shared by the browser and the
// server. Shared by both, so it has no DOM lib and no ambient @types, like the engine. It imports engine
// types only (ADR-001, spec 4.1); lint enforces `import type`.
// `api-surface.test.ts` compares this surface with `__snapshots__/api-surface.txt`: adding, removing or
// reshaping an export is a visible change in review. `Transport` and `InMemoryTransport` came with M5-T02;
// `FaultyTransport` arrives with M6-T05.

export { decodeMessage, encodeMessage } from './codec.js';
export { ProtocolError } from './errors.js';
export { InMemoryTransport } from './in-memory-transport.js';
export type { ProtocolErrorCode } from './errors.js';
export { MAX_CLIENT_FRAME_BYTES, MAX_SERVER_FRAME_BYTES, PROTOCOL_VERSION } from './limits.js';
export { ClientMessageSchema, DeltaEventSchema, ServerMessageSchema } from './messages.js';
export type { ClientMessage, ServerMessage } from './messages.js';
export type { Transport } from './transport.js';
export { ReplayLogSchema } from './replay-log.js';
export { FinishedGameViewSchema, LiveGameViewSchema } from './schemas.js';
export type { DeltaEvent, FinishedGameView, LiveGameView } from './types.js';
