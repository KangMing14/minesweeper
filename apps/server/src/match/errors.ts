/**
 * Why the match code refused something. A refusal is expected input from a client (a third player, a command
 * too early), not a bug, so it is a code that the connection layer turns into an `error` frame (M5-T05).
 */
export type MatchErrorCode =
  /** The match already has two players. */
  | 'match-full'
  /** This player id is already in the match. */
  | 'already-joined'
  /** No match has this join code. */
  | 'unknown-code'
  /** This player id is not in the match. */
  | 'unknown-player'
  /** The match is not in a state that allows this (a command before the start, anything after the end). */
  | 'illegal-state'
  /** This player's run is over (a mine, a win, or the command limit), so it takes no more commands. */
  | 'run-over'
  /** The command is not well formed for this board. */
  | 'bad-command'
  /** The difficulty is not one of the engine's presets. */
  | 'unknown-preset'
  /** Only the two-player race can be a match. */
  | 'unsupported-mode'
  /** No unused join code was found after several tries. */
  | 'no-free-code';

/**
 * A refusal from `Match` or `MatchManager`, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * try {
 *   manager.join('NOPE22', { id: 'a' });
 * } catch (error) {
 *   if (error instanceof MatchError) error.code; // 'unknown-code'
 * }
 * ```
 */
export class MatchError extends Error {
  /** What went wrong, as a stable code. */
  readonly code: MatchErrorCode;

  /** Makes an error with the given code and a sentence for the log. The sentence is never sent to a client. */
  constructor(code: MatchErrorCode, message: string) {
    super(message);
    this.name = 'MatchError';
    this.code = code;
  }
}
