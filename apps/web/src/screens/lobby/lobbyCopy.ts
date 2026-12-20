import { formatDuration } from '../../format.js';
import type { RemoteMatchResult } from '../../session/RemoteSession.js';
import type { RoundTripSummary } from '../../session/roundTrip.js';

// M5-T07. The words of the online flow, in one place so a test can pin every case. Written with /ux-copy: an
// error says what happened and what to do, sentences end with a full stop, the app's own terms are kept
// ("match", "board", "difficulty"), and nothing here repeats text from outside. The server's own sentences are
// fixed per code (`client-errors.ts`), but they are worded for a log reader; these are worded for a player.

const RELOAD = 'Something went wrong talking to the server. Reload the page and try again.';

const ERRORS: Readonly<Record<string, string>> = {
  'unknown-code': 'No match has that code. Check the code and try again.',
  'match-full': 'That match already has two players. Ask your friend for a new code.',
  'already-joined': 'You’re already in that match.',
  'already-in-match': 'You’re already in a match. Leave it before starting another.',
  'unknown-preset': 'That difficulty isn’t available online. Pick another one.',
  'unsupported-mode':
    'Online matches are races between two players. Pick a difficulty and create a race.',
  'no-free-code': 'The server is busy right now. Try again in a moment.',
  'protocol-mismatch': 'This page and the server are out of step. Reload the page to update it.',
  'illegal-state': 'That isn’t possible at this point in the match.',
  'hello-required': RELOAD,
  'already-greeted': RELOAD,
  'not-in-match': 'You’re not in a match. Create one, or join with a code.',
  'connection-closed':
    'The connection to the server was lost. Matches can’t be resumed yet, so start a new one.',
  'invalid-json': RELOAD,
  oversize: RELOAD,
  'unknown-type': RELOAD,
  schema: RELOAD,
  'bad-sequence':
    'The server stopped accepting your moves because one arrived out of order. Leave the match and start a new one.',
  'bad-command':
    'The server refused a move that doesn’t fit this board. Leave the match and start a new one.',
  'run-over': 'Your run is over, so no more moves count.',
};

/**
 * What to tell the player about a refusal or a fault.
 *
 * @param code - A server `error` code, a protocol error code, or a session code such as `connection-closed`.
 * @param serverMessage - The server's own sentence. Used only for a code this client does not know.
 * @returns A sentence that says what happened and what to do.
 * @example
 * ```ts
 * describeClientError('unknown-code', ''); // 'No match has that code. Check the code and try again.'
 * ```
 */
export function describeClientError(code: string, serverMessage: string): string {
  if (Object.hasOwn(ERRORS, code)) return ERRORS[code] ?? RELOAD;
  const text = serverMessage.trim();
  return text === '' ? 'Something went wrong. Reload the page and try again.' : text;
}

/**
 * What to tell the player when the connection could not be made.
 *
 * @param url - The address that was tried.
 * @param reason - The message of the transport's error.
 * @returns A sentence that names the address and the usual causes.
 * @example
 * ```ts
 * describeConnectFailure('ws://localhost:3000/ws', 'could not connect to the server');
 * ```
 */
export function describeConnectFailure(url: string, reason: string): string {
  if (reason.includes('not a valid server address')) {
    return `The server address ${url} isn’t a valid WebSocket address. Check the VITE_SERVER_URL setting this page was built with.`;
  }
  return `Couldn’t reach the server at ${url}. Check that it is running, and that this page’s address is in the server’s ALLOWED_ORIGINS.`;
}

/** The two lines that say how a match ended. */
export interface OnlineResultCopy {
  readonly headline: string;
  readonly detail: string;
}

const time = (ms: number | null): string => (ms === null ? '' : formatDuration(ms));

/**
 * How a finished match reads from the player's own seat. `MatchOutcome.reason` was written for the match, so
 * the words are worked out from the result entries and from the player's own final view: a `lost` entry with no
 * time is either a mine or being cut off by the other player's win (ADR-017), and only the player's own view
 * (`lost` against `playing`) tells which. What happened to the other player's board is not known to this player
 * beyond that they did not finish, so it is not guessed.
 *
 * @param match - The match result from the session.
 * @returns A headline and one sentence.
 * @example
 * ```ts
 * describeOnlineResult(session.matchResult()!).headline; // 'You won'
 * ```
 */
export function describeOnlineResult(match: RemoteMatchResult): OnlineResultCopy {
  const { outcome, results, you } = match;
  const me = you === undefined ? undefined : results[you];
  const other = you === undefined ? undefined : results[you === 0 ? 1 : 0];
  if (me === undefined || other === undefined) {
    return {
      headline: 'The match is over',
      detail: 'The server didn’t say which result is yours.',
    };
  }

  if (outcome.winnerIndex === null) {
    if (me.outcome === 'won' && other.outcome === 'won') {
      return { headline: 'It’s a tie', detail: `You both finished in ${time(me.timeMs)}.` };
    }
    return { headline: 'It’s a tie', detail: 'You both hit a mine and got equally far.' };
  }

  if (outcome.winnerIndex === you) {
    switch (outcome.reason) {
      case 'faster':
        return {
          headline: 'You won',
          detail: `You cleared the board in ${time(me.timeMs)}, ${time(
            Math.abs((other.timeMs ?? 0) - (me.timeMs ?? 0)),
          )} faster than the other player.`,
        };
      case 'progress':
        return {
          headline: 'You won',
          detail: 'You both hit a mine, and you had cleared more of the board.',
        };
      case 'forfeit':
        return { headline: 'You won', detail: 'The other player left the match.' };
      default:
        return {
          headline: 'You won',
          detail:
            me.timeMs === null
              ? 'The other player didn’t finish.'
              : `You cleared the board in ${time(me.timeMs)}. The other player didn’t finish.`,
        };
    }
  }

  // The other player won.
  switch (outcome.reason) {
    case 'faster':
      return {
        headline: 'The other player won',
        detail: `They cleared the board in ${time(other.timeMs)}, ${time(
          Math.abs((me.timeMs ?? 0) - (other.timeMs ?? 0)),
        )} ahead of you.`,
      };
    case 'progress':
      return {
        headline: 'The other player won',
        detail: 'You both hit a mine, and they had cleared more of the board.',
      };
    case 'forfeit':
      return { headline: 'The other player won', detail: 'You left the match.' };
    default:
      return match.view.status === 'lost'
        ? {
            headline: 'You hit a mine',
            detail: `The other player cleared the board in ${time(other.timeMs)}.`,
          }
        : {
            headline: 'The other player won',
            detail: `They cleared the board in ${time(other.timeMs)}, when you had cleared ${me.safeCellsRevealed} safe cells.`,
          };
  }
}

/**
 * The sentence under the result that says how fast the server answered the player's commands (M5-T08). It is
 * the same on every device, so a run on a phone over Wi-Fi gives a number to write down without any tool.
 *
 * @param summary - The summary from `RemoteSession.roundTrip()`.
 * @returns One sentence, in milliseconds to a tenth.
 * @example
 * ```ts
 * describeRoundTrip({ count: 1, p50Ms: 12, p95Ms: 12, maxMs: 12 });
 * // 'Round trip to the server: median 12.0 ms, 95th percentile 12.0 ms, slowest 12.0 ms, over 1 command.'
 * ```
 */
export function describeRoundTrip(summary: RoundTripSummary): string {
  const ms = (value: number): string => `${value.toFixed(1)} ms`;
  const unit = summary.count === 1 ? 'command' : 'commands';
  return (
    `Round trip to the server: median ${ms(summary.p50Ms)}, 95th percentile ${ms(summary.p95Ms)}, ` +
    `slowest ${ms(summary.maxMs)}, over ${String(summary.count)} ${unit}.`
  );
}
