/**
 * The version of the wire protocol. A client sends it in `hello`; a server that does not speak it answers
 * with an `error`.
 *
 * @example
 * ```ts
 * const hello = { type: 'hello', protocol: PROTOCOL_VERSION } as const;
 * ```
 */
export const PROTOCOL_VERSION = 1;

/**
 * The largest frame a client may send, in UTF-8 bytes (the M5 vocabulary: 4 KB). A server also hands it to
 * `ws` as `maxPayload`, so an oversize frame is refused before it is read into memory.
 *
 * @example
 * ```ts
 * MAX_CLIENT_FRAME_BYTES; // 4096
 * ```
 */
export const MAX_CLIENT_FRAME_BYTES = 4096;

/**
 * The largest frame a server may send, in UTF-8 bytes. The biggest frame is a `result` with the finished
 * view of a 100 by 100 board (about 250 KB); one mebibyte leaves room and still stops a runaway frame.
 *
 * @example
 * ```ts
 * MAX_SERVER_FRAME_BYTES; // 1048576
 * ```
 */
export const MAX_SERVER_FRAME_BYTES = 1_048_576;

/**
 * The most commands a replay log may hold. A literal repeat of the engine's `MAX_REPLAY_COMMANDS`, because
 * `protocol` imports engine types only (ADR-001, spec 4.1); a test fails if the two ever differ.
 *
 * @internal
 */
export const MAX_REPLAY_LOG_COMMANDS = 100_000;

/**
 * The largest board side the engine accepts (`validateBoardConfig`).
 *
 * @internal
 */
export const MAX_BOARD_SIDE = 100;

/**
 * The most cells a board can have, so the largest valid cell index plus one.
 *
 * @internal
 */
export const MAX_CELLS = MAX_BOARD_SIDE * MAX_BOARD_SIDE;
