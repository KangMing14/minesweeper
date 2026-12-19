import type { BoardConfig } from '@minesweeper/engine';
import type { ServerMessage } from '@minesweeper/protocol';
import type { RemoteMatchResult } from '../../session/RemoteSession.js';

// M5-T07. The phases of an online match as a pure reducer over what the server says. The screen holds one of
// these; the connection and the session are live objects and stay outside it. A frame that does not belong to
// the phase is ignored, so a late or repeated frame can never move the screen backwards.

/** Where an online match is. */
export type OnlinePhase =
  'connecting' | 'failed' | 'choose' | 'lobby' | 'countdown' | 'racing' | 'finished' | 'closed';

/** One seat of the lobby, as the server's `lobby` frame lists it. */
export interface LobbyPlayer {
  readonly id: string;
  readonly ready: boolean;
}

/** Something to tell the player: a server refusal, a failed connection, a closed one. */
export interface Notice {
  /** A server `error` code, or `connect-failed` or `connection-closed`. */
  readonly code: string;
  /** The server's own text, or the transport's reason. The screen words it again (`lobbyCopy.ts`). */
  readonly message: string;
}

/** What the online screen knows about the match. */
export interface OnlineState {
  readonly phase: OnlinePhase;
  /** This player's id, from `welcome`. */
  readonly youId: string | null;
  /** The join code, once there is a match. */
  readonly code: string | null;
  /** The players in the lobby, in join order. */
  readonly players: readonly LobbyPlayer[];
  /** The start signal on the server's clock, from `countdown`. */
  readonly startsAtServerMs: number | null;
  /** The board, from `started`. */
  readonly config: BoardConfig | null;
  /** The last thing worth telling the player; `null` when there is nothing. */
  readonly notice: Notice | null;
  /** The match result, once the match has ended. */
  readonly match: RemoteMatchResult | null;
}

/** Something that happens to the online screen. */
export type OnlineAction =
  | { readonly type: 'connecting' }
  | { readonly type: 'connectFailed'; readonly message: string }
  | { readonly type: 'server'; readonly message: ServerMessage }
  | { readonly type: 'matchEnd'; readonly match: RemoteMatchResult }
  | { readonly type: 'closed' }
  | { readonly type: 'dismissNotice' };

/** The state when the screen opens: connecting, with nothing known. */
export const INITIAL_ONLINE_STATE: OnlineState = {
  phase: 'connecting',
  youId: null,
  code: null,
  players: [],
  startsAtServerMs: null,
  config: null,
  notice: null,
  match: null,
};

const isOver = (phase: OnlinePhase): boolean =>
  phase === 'finished' || phase === 'failed' || phase === 'closed';

/**
 * The next state of the online screen.
 *
 * @param state - The state now.
 * @param action - What happened.
 * @returns The next state; the same object when the action does not apply in this phase.
 * @example
 * ```ts
 * onlineReducer(INITIAL_ONLINE_STATE, { type: 'server', message: welcome }).phase; // 'choose'
 * ```
 */
export function onlineReducer(state: OnlineState, action: OnlineAction): OnlineState {
  switch (action.type) {
    case 'connecting':
      return INITIAL_ONLINE_STATE;
    case 'connectFailed':
      return {
        ...state,
        phase: 'failed',
        notice: { code: 'connect-failed', message: action.message },
      };
    case 'dismissNotice':
      return state.notice === null ? state : { ...state, notice: null };
    case 'closed':
      if (isOver(state.phase)) return state;
      return {
        ...state,
        phase: 'closed',
        notice: { code: 'connection-closed', message: '' },
      };
    case 'matchEnd':
      if (isOver(state.phase) || state.phase === 'connecting' || state.phase === 'choose') {
        return state;
      }
      return { ...state, phase: 'finished', match: action.match, notice: null };
    case 'server':
      return onServerMessage(state, action.message);
  }
}

function onServerMessage(state: OnlineState, message: ServerMessage): OnlineState {
  const { phase } = state;
  switch (message.type) {
    case 'welcome':
      return phase === 'connecting'
        ? { ...state, phase: 'choose', youId: message.playerId, notice: null }
        : state;
    case 'lobby':
      if (phase !== 'choose' && phase !== 'lobby' && phase !== 'countdown') return state;
      return {
        ...state,
        phase: phase === 'countdown' ? 'countdown' : 'lobby',
        code: message.code,
        players: message.players,
        notice: null,
      };
    case 'countdown':
      return phase === 'lobby'
        ? { ...state, phase: 'countdown', startsAtServerMs: message.startsAtServerMs, notice: null }
        : state;
    case 'started':
      return phase === 'lobby' || phase === 'countdown'
        ? { ...state, phase: 'racing', config: message.config, notice: null }
        : state;
    case 'error':
      // Before the welcome the connection itself is refused (a protocol mismatch, say): there is no screen to
      // go back to, so it is a failed connection.
      if (phase === 'connecting') {
        return {
          ...state,
          phase: 'failed',
          notice: { code: message.code, message: message.message },
        };
      }
      return isOver(phase)
        ? state
        : { ...state, notice: { code: message.code, message: message.message } };
    case 'delta':
    case 'opponentProgress':
    case 'result':
      // The session handles these; `matchEnd` is how the result reaches the screen.
      return state;
  }
}
