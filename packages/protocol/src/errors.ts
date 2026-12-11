/**
 * Why a frame was refused: the text was not JSON, was too long, named a message type that does not exist on
 * this side of the wire, or broke the schema of its type.
 *
 * @example
 * ```ts
 * const code: ProtocolErrorCode = 'oversize';
 * ```
 */
export type ProtocolErrorCode = 'invalid-json' | 'oversize' | 'unknown-type' | 'schema';

/**
 * A frame that did not pass `decodeMessage`, or a message that `encodeMessage` refused to send.
 *
 * @remarks `reason` is also the `message`. It says where the problem is and what kind it is, in under 160
 * characters, and never repeats the offending text, so it is safe to log at any level.
 *
 * @example
 * ```ts
 * const result = decodeMessage('{', ClientMessageSchema);
 * if (result instanceof ProtocolError) console.log(result.code); // 'invalid-json'
 * ```
 */
export class ProtocolError extends Error {
  /** The kind of problem. */
  readonly code: ProtocolErrorCode;
  /** Where the problem is and what it is, in a few words. */
  readonly reason: string;

  /**
   * @param code - The kind of problem.
   * @param reason - Where the problem is and what it is.
   */
  constructor(code: ProtocolErrorCode, reason: string) {
    super(reason);
    this.name = 'ProtocolError';
    this.code = code;
    this.reason = reason;
  }
}
