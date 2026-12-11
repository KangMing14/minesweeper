import type { z } from 'zod';
import { ProtocolError } from './errors.js';
import { MAX_CLIENT_FRAME_BYTES, MAX_SERVER_FRAME_BYTES } from './limits.js';
import { ClientMessageSchema, ServerMessageSchema } from './messages.js';
import type { ClientMessage, ServerMessage } from './messages.js';

const CLIENT_TYPES: ReadonlySet<string> = new Set(
  ClientMessageSchema.options.map((option) => option.shape.type.value),
);

/** True when the UTF-8 form of `text` is longer than `limit` bytes. The protocol has no `TextEncoder`. */
function exceedsBytes(text: string, limit: number): boolean {
  // Every UTF-16 unit takes at least one byte, so a long string is refused without reading it.
  if (text.length > limit) return true;
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4; // a surrogate pair is one astral character
        i++;
      } else bytes += 3;
    } else bytes += 3;
    if (bytes > limit) return true;
  }
  return false;
}

/** A reason of at most 160 characters from the first problem, with the path and no copy of the input. */
function reasonOf(issue: z.core.$ZodIssue | undefined): string {
  if (issue === undefined) return 'message does not match its schema';
  const where = issue.path
    .map((part) => (typeof part === 'number' ? `[${part}]` : `.${String(part)}`))
    .join('');
  const what = issue.code === 'unrecognized_keys' ? 'unknown key' : issue.message;
  return `${where.length > 0 ? where.slice(0, 60) : 'message'}: ${what}`.slice(0, 160);
}

/**
 * Turns one frame of text into a validated message, or says why it cannot.
 *
 * @param raw - The text frame as received.
 * @param schema - `ClientMessageSchema` on the server, `ServerMessageSchema` on the client.
 * @param maxBytes - The largest frame to accept, in UTF-8 bytes. Default: `MAX_CLIENT_FRAME_BYTES` for
 * `ClientMessageSchema`, `MAX_SERVER_FRAME_BYTES` for anything else.
 * @returns The typed message, or a `ProtocolError`. It returns the error instead of throwing, and it never
 * throws on any input, hostile or not.
 *
 * @example
 * ```ts
 * const message = decodeMessage('{"type":"ready"}', ClientMessageSchema); // { type: 'ready' }
 * const error = decodeMessage('{', ClientMessageSchema); // ProtocolError with code 'invalid-json'
 * ```
 */
export function decodeMessage<S extends z.ZodType>(
  raw: string,
  schema: S,
  maxBytes?: number,
): z.output<S> | ProtocolError {
  if (typeof raw !== 'string') return new ProtocolError('invalid-json', 'frame is not text');
  const limit =
    maxBytes ??
    ((schema as z.ZodType) === ClientMessageSchema
      ? MAX_CLIENT_FRAME_BYTES
      : MAX_SERVER_FRAME_BYTES);
  if (exceedsBytes(raw, limit))
    return new ProtocolError('oversize', `frame is larger than ${limit} bytes`);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new ProtocolError('invalid-json', 'frame is not valid JSON');
  }

  let result;
  try {
    result = schema.safeParse(parsed);
  } catch {
    return new ProtocolError('schema', 'message could not be checked');
  }
  if (result.success) return result.data as z.output<S>;

  const issue = result.error.issues[0];
  const typeProblem =
    issue?.code === 'invalid_union' && issue.path.length === 1 && issue.path[0] === 'type';
  if (typeProblem && typeof (parsed as { type?: unknown } | null)?.type === 'string') {
    return new ProtocolError('unknown-type', 'message type is not known on this side');
  }
  return new ProtocolError('schema', reasonOf(issue));
}

/**
 * Turns a message into one JSON text frame, after checking it against the schema of its side.
 *
 * @param message - A client message or a server message.
 * @returns The frame.
 * @throws `ProtocolError` if the message does not match its schema or is longer than its side allows. A
 * message built by our own code that fails here is a bug, and refusing it is what keeps a mine position
 * from reaching the wire by mistake (D-14).
 *
 * @example
 * ```ts
 * const frame = encodeMessage({ type: 'ready' }); // the JSON text of the message
 * ```
 */
export function encodeMessage(message: ClientMessage | ServerMessage): string {
  const type = (message as { type?: unknown } | null)?.type;
  const fromClient = typeof type === 'string' && CLIENT_TYPES.has(type);
  const schema: z.ZodType = fromClient ? ClientMessageSchema : ServerMessageSchema;
  const checked = schema.safeParse(message);
  if (!checked.success) throw new ProtocolError('schema', reasonOf(checked.error.issues[0]));
  const frame = JSON.stringify(message);
  const limit = fromClient ? MAX_CLIENT_FRAME_BYTES : MAX_SERVER_FRAME_BYTES;
  if (exceedsBytes(frame, limit))
    throw new ProtocolError('oversize', `frame is larger than ${limit} bytes`);
  return frame;
}
