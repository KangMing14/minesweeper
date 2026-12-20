import type { Clock } from '@minesweeper/engine';
import { useEffect, useMemo, useReducer, useRef, useState, type JSX } from 'react';
import { useAnnounce } from '../../a11y/Announcer.js';
import { connectToServer, type ServerConnection } from '../../net/connect.js';
import { SystemClock } from '../../session/SystemClock.js';
import { PRIMARY_BUTTON, SCREEN_HEADING, SECONDARY_BUTTON } from '../styles.js';
import { useFocusOnMount } from '../useFocusOnMount.js';
import { ChooseStep } from './ChooseStep.js';
import { ConnectionStatus } from './ConnectionStatus.js';
import { CountdownStep } from './CountdownStep.js';
import { LobbyStep } from './LobbyStep.js';
import { describeClientError, describeConnectFailure } from './lobbyCopy.js';
import { INITIAL_ONLINE_STATE, onlineReducer } from './onlineFlow.js';
import { OnlineRaceScreen } from './OnlineRaceScreen.js';
import { OnlineResultScreen } from './OnlineResultScreen.js';

// M5-T07. The online race as one screen of the client. It owns the connection: it opens it when it appears,
// listens to the `RemoteSession` through its taps (the session owns the transport's one handler, M5-T06), keeps
// the phase in `onlineReducer`, and closes the connection when it goes. Lobby, countdown, race and result are
// phases of this one screen because the connection that they share is a live object and not store state.

/** Props of `OnlineScreen`. */
export interface OnlineScreenProps {
  /** The server's WebSocket address (`serverUrl()` in the app). */
  readonly serverUrl: string;
  /** Called when the player leaves for the menu. The connection is closed when the screen goes. */
  readonly onMenu: () => void;
  /** Opens the connection. Defaults to `connectToServer`; tests give an in-memory one. */
  readonly createConnection?: (url: string) => Promise<ServerConnection>;
  /** The clock of the session and of the countdown. Defaults to `SystemClock`. */
  readonly clock?: Clock;
  /** How often the countdown refreshes. Defaults to a tenth of a second. */
  readonly countdownTickMs?: number;
}

/** A heading, a reason and the two ways out, for a connection that is not there. */
function Unavailable(props: {
  readonly heading: string;
  readonly text: string;
  readonly primary: string;
  readonly onPrimary: () => void;
  readonly onMenu: () => void;
}): JSX.Element {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  return (
    <section aria-label={props.heading} className="flex flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
        {props.heading}
      </h2>
      <p role="alert" className="max-w-prose rounded-md border border-danger px-3 py-2 text-danger">
        {props.text}
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={PRIMARY_BUTTON} onClick={props.onPrimary}>
          {props.primary}
        </button>
        <button type="button" className={SECONDARY_BUTTON} onClick={props.onMenu}>
          Back to menu
        </button>
      </div>
    </section>
  );
}

/** What the player is told while the connection is being made. */
function Connecting({ onMenu }: { readonly onMenu: () => void }): JSX.Element {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  return (
    <section aria-label="Race online" className="flex flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
        Race online
      </h2>
      <p className="max-w-prose text-ink-muted">Hang on while we reach the server.</p>
      <div>
        <button type="button" className={SECONDARY_BUTTON} onClick={onMenu}>
          Back to menu
        </button>
      </div>
    </section>
  );
}

/**
 * The online race: connect, create or join a match, the lobby, the countdown, the race and the result.
 *
 * @remarks
 * Opening the screen opens the connection, and leaving it closes the connection. A match cannot be resumed after
 * a dropped connection (M6), so a lost connection ends the match on this screen with a way to start another.
 * "New match" after a result is a fresh connection, because a server connection holds one match at a time.
 *
 * @param props - The server address, the way out and, for tests, the connection and the clock.
 * @returns The screen.
 * @example
 * ```tsx
 * <OnlineScreen serverUrl={serverUrl()} onMenu={toMenu} />
 * ```
 */
export function OnlineScreen(props: OnlineScreenProps): JSX.Element {
  const { serverUrl, onMenu, countdownTickMs } = props;
  const [state, dispatch] = useReducer(onlineReducer, INITIAL_ONLINE_STATE);
  const [attempt, setAttempt] = useState(0);
  const [connection, setConnection] = useState<ServerConnection | null>(null);
  const clock = useMemo(() => props.clock ?? new SystemClock(), [props.clock]);
  const latest = useRef(props);
  latest.current = props;
  const announce = useAnnounce();
  const announceRef = useRef(announce);
  announceRef.current = announce;
  /** The server's clock minus ours, from `welcome`: how the countdown reads the server's time. */
  const offset = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let live: ServerConnection | undefined;
    dispatch({ type: 'connecting' });
    setConnection(null);
    const open = latest.current.createConnection ?? ((url: string) => connectToServer(url, clock));
    open(serverUrl).then(
      (opened) => {
        // The screen went away, or tried again, while the connection was being made: let it go.
        if (cancelled) {
          opened.session.dispose();
          return;
        }
        live = opened;
        const { session } = opened;
        session.onServerMessage((message) => {
          if (message.type === 'welcome') offset.current = message.serverTimeMs - clock.nowMs();
          dispatch({ type: 'server', message });
        });
        session.onError(({ code, message }) => {
          if (code === 'connection-closed') dispatch({ type: 'closed' });
          // A subscriber's bug is not something the player can act on.
          else if (code !== 'listener-failed') {
            dispatch({ type: 'server', message: { type: 'error', code, message } });
          }
        });
        session.onMatchEnd((match) => {
          dispatch({ type: 'matchEnd', match });
        });
        setConnection(opened);
      },
      (error: unknown) => {
        if (!cancelled) {
          dispatch({ type: 'connectFailed', message: error instanceof Error ? error.message : '' });
        }
      },
    );
    return () => {
      cancelled = true;
      live?.session.dispose();
    };
  }, [attempt, serverUrl, clock]);

  // Said once per change, never repeated by a re-render.
  const seen = useRef({ phase: state.phase, players: state.players });
  useEffect(() => {
    const before = seen.current;
    seen.current = { phase: state.phase, players: state.players };
    const say = announceRef.current;
    if (state.phase === 'choose' && before.phase !== 'choose') say('Connected to the server.');
    if (state.phase === 'lobby' && before.phase !== 'lobby' && state.code !== null) {
      say(`Match code ${state.code.split('').join(' ')}. Share it with your friend.`);
    }
    if (state.phase === 'lobby' && before.phase === 'lobby') {
      const had = (id: string): boolean => before.players.some((player) => player.id === id);
      const other = state.players.find((player) => player.id !== state.youId);
      const was = before.players.find((player) => player.id === other?.id);
      if (other !== undefined && !had(other.id)) say('The other player joined.');
      else if (other?.ready === true && was?.ready === false) say('The other player is ready.');
    }
  }, [state.phase, state.players, state.code, state.youId]);

  const send = connection?.send;
  const notice =
    state.notice === null ? null : describeClientError(state.notice.code, state.notice.message);
  const retry = (): void => {
    setAttempt((n) => n + 1);
  };

  let body: JSX.Element;
  switch (state.phase) {
    case 'connecting':
      body = <Connecting onMenu={onMenu} />;
      break;
    case 'failed':
      body = (
        <Unavailable
          heading="Can’t connect"
          text={
            state.notice?.code === 'connect-failed'
              ? describeConnectFailure(serverUrl, state.notice.message)
              : (notice ?? describeConnectFailure(serverUrl, ''))
          }
          primary="Try again"
          onPrimary={retry}
          onMenu={onMenu}
        />
      );
      break;
    case 'closed':
      body = (
        <Unavailable
          heading="Connection lost"
          text={describeClientError('connection-closed', '')}
          primary="New match"
          onPrimary={retry}
          onMenu={onMenu}
        />
      );
      break;
    case 'choose':
      body = (
        <ChooseStep
          notice={notice}
          onMenu={onMenu}
          onCreate={(presetId) => {
            dispatch({ type: 'dismissNotice' });
            send?.({ type: 'create', modeId: 'race', preset: presetId });
          }}
          onJoin={(code) => {
            dispatch({ type: 'dismissNotice' });
            send?.({ type: 'join', code });
          }}
        />
      );
      break;
    case 'lobby':
      body = (
        <LobbyStep
          code={state.code ?? ''}
          players={state.players}
          youId={state.youId}
          notice={notice}
          announce={announce}
          onReady={() => {
            send?.({ type: 'ready' });
          }}
          onLeave={onMenu}
        />
      );
      break;
    case 'countdown':
      body =
        state.startsAtServerMs === null ? (
          <Connecting onMenu={onMenu} />
        ) : (
          <CountdownStep
            startsAtServerMs={state.startsAtServerMs}
            serverNowMs={() => clock.nowMs() + offset.current}
            announce={announce}
            {...(countdownTickMs === undefined ? {} : { tickMs: countdownTickMs })}
          />
        );
      break;
    case 'racing':
      body =
        connection === null || state.config === null ? (
          <Connecting onMenu={onMenu} />
        ) : (
          <>
            {notice !== null && (
              <p
                role="alert"
                className="mb-4 max-w-prose rounded-md border border-danger px-3 py-2 text-danger"
              >
                {notice}
              </p>
            )}
            <OnlineRaceScreen session={connection.session} config={state.config} onLeave={onMenu} />
          </>
        );
      break;
    case 'finished':
      body =
        state.match === null || state.config === null ? (
          <Connecting onMenu={onMenu} />
        ) : (
          <OnlineResultScreen
            match={state.match}
            config={state.config}
            roundTrip={connection?.session.roundTrip()}
            onNewMatch={retry}
            onMenu={onMenu}
          />
        );
      break;
  }

  return (
    <div className="flex flex-col gap-4">
      <ConnectionStatus phase={state.phase} />
      {body}
    </div>
  );
}
