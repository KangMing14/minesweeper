// The `error` frames of the server (M5-T05). A client never receives the text of an internal exception: every
// refusal has a code and a fixed sentence, so a message can neither leak server state nor repeat client input.
import type { ProtocolErrorCode } from '@minesweeper/protocol';
import type { ServerMessage } from '@minesweeper/protocol';
import type { MatchErrorCode } from './errors.js';

/** The codes of the `error` frames that the connection layer itself adds to the match's and the protocol's. */
export type ConnectionErrorCode =
  | 'hello-required'
  | 'already-greeted'
  | 'protocol-mismatch'
  | 'not-in-match'
  | 'already-in-match'
  | 'bad-sequence';

/** Every `code` that an `error` frame can carry. */
export type ClientErrorCode = MatchErrorCode | ProtocolErrorCode | ConnectionErrorCode;

const TEXT: Readonly<Record<MatchErrorCode | ConnectionErrorCode, string>> = {
  'match-full': 'That match already has two players.',
  'already-joined': 'You are already in that match.',
  'unknown-code': 'No match has that code.',
  'unknown-player': 'You are not in this match.',
  'illegal-state': 'That is not allowed right now.',
  'run-over': 'Your run is over.',
  'bad-command': 'That command is not valid on this board.',
  'unknown-preset': 'That difficulty does not exist.',
  'unsupported-mode': 'That mode cannot be played against another player.',
  'no-free-code': 'The server is busy. Try again in a moment.',
  'hello-required': 'Say hello first.',
  'already-greeted': 'You have already said hello.',
  'protocol-mismatch': 'This server speaks another version of the protocol. Reload the page.',
  'not-in-match': 'You are not in a match.',
  'already-in-match': 'You are already in a match.',
  'bad-sequence': 'That command is out of order.',
};

/**
 * Builds the `error` frame for a refusal made by the match or by the connection layer.
 *
 * @param code - What was refused.
 * @returns The frame, with a fixed sentence for `code`.
 * @example
 * ```ts
 * errorFrame('unknown-code'); // { type: 'error', code: 'unknown-code', message: 'No match has that code.' }
 * ```
 */
export function errorFrame(code: MatchErrorCode | ConnectionErrorCode): ServerMessage {
  return { type: 'error', code, message: TEXT[code] };
}

/**
 * Builds the `error` frame for a frame that did not decode. `reason` comes from `ProtocolError`, which names
 * the path and the kind of problem and never repeats the input, so it is safe to send back.
 *
 * @param code - The kind of problem.
 * @param reason - The protocol error's own reason.
 * @returns The frame.
 * @example
 * ```ts
 * protocolErrorFrame('schema', 'action.index: expected a number'); // { type: 'error', code: 'schema', message: ... }
 * ```
 */
export function protocolErrorFrame(code: ProtocolErrorCode, reason: string): ServerMessage {
  return { type: 'error', code, message: reason.slice(0, 500) || 'Invalid message.' };
}
