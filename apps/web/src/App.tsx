import type { BoardConfig, Clock } from '@minesweeper/engine';
import { useContext, useEffect, useState, type JSX, type ReactNode } from 'react';
import { AnnouncerProvider } from './a11y/Announcer.js';
import { SkipLink } from './a11y/SkipLink.js';
import { createGhostStore } from './ghost/createGhostStore.js';
import type { GhostStore } from './ghost/GhostStore.js';
import { ghostTimeMs } from './ghost/ghostRace.js';
import { attachRestartKeys } from './input/restartKeys.js';
import { serverUrl as defaultServerUrl, type ServerConnection } from './net/connect.js';
import { GhostRaceScreen } from './screens/GhostRaceScreen.js';
import { OnlineScreen } from './screens/lobby/OnlineScreen.js';
import { MenuScreen } from './screens/MenuScreen.js';
import { PlayScreen } from './screens/PlayScreen.js';
import { presetInfo, raceModeOf } from './screens/presets.js';
import { RaceResultScreen } from './screens/RaceResultScreen.js';
import { ResultScreen } from './screens/ResultScreen.js';
import type { GameSession } from './session/GameSession.js';
import { AppStoreContext, createAppStore, useAppStore, type AppStore } from './state/appStore.js';
import { createStatsStore } from './stats/createStatsStore.js';
import type { StatsStore } from './stats/StatsStore.js';
import { applyTheme, nextTheme, type ThemePreference } from './theme.js';

/** Props of `App`. All are for tests; the app itself passes nothing. */
export interface AppProps {
  /** The store of the client. Defaults to a new one, on the menu. */
  readonly store?: AppStore;
  /** Makes the session of a game. Defaults to a `LocalSession` on the system clock. */
  readonly createSession?: (config: BoardConfig, seed: number) => GameSession;
  /** Where finished games are recorded (M3-T07). Defaults to the browser's `localStorage`, or memory. */
  readonly statsStore?: StatsStore;
  /** Where the best run of each difficulty is kept, to be raced as a ghost (M4-T05). Defaults to `localStorage`, or memory. */
  readonly ghostStore?: GhostStore;
  /** The server's WebSocket address for the online race (M5-T07). Defaults to `serverUrl()`. */
  readonly serverUrl?: string;
  /** Opens the connection of the online race. Defaults to a real WebSocket. */
  readonly createConnection?: (url: string) => Promise<ServerConnection>;
  /** The clock of the online race (its session and countdown). Defaults to the system clock. */
  readonly clock?: Clock;
}

/** The parts of `AppProps` that only the online screen needs. */
type OnlineProps = Pick<AppProps, 'serverUrl' | 'createConnection' | 'clock'>;

/**
 * The element that wraps the play and result screens, and the only place where R and Shift+R are heard.
 *
 * WCAG 2.1.4 (Character Key Shortcuts, level A) asks that a shortcut made of one printable character can be
 * turned off, remapped, or is active only while a component of the page has the focus. This is the third:
 * the listener is on this region, not on the window, so a key typed with the focus anywhere else (the theme
 * button, the address bar, a screen reader's browse mode) never restarts a game. The board takes the focus
 * when a game starts and the result heading takes it on the result screen, so in normal play the keys work as
 * before. The store still refuses a restart that the screen table does not allow (developer decision of
 * 2026-11-27, M3-T08; it replaces the window listener approved in M3-T06).
 *
 * @remarks
 * The region has `tabIndex={-1}` (M3-T12, review I4). A click on something inside the game that cannot take the
 * focus (text, the HUD, the finished board, which is a non-focusable image) moves the focus to the nearest
 * ancestor that can, and without this that was `<body>`, outside the region, so R stopped working while the
 * hint beside it said to press it. With it the region takes the focus, the listener stays on the region, and
 * there is still no window listener, so WCAG 2.1.4 holds. `-1` keeps the region out of the tab order: it is
 * not a control, and a keyboard user has the board and the buttons. For the same reason its outline is off
 * (`outline-none`, this element only): a click that lands on text must not draw a frame around the whole
 * game, and every control inside keeps the global focus style.
 */
function GameRegion({
  onNewBoard,
  onRetry,
  children,
}: {
  readonly onNewBoard: () => void;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  // A state and not a ref: the effect must run when the element exists, and again if it is replaced.
  const [region, setRegion] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (region === null) return undefined;
    return attachRestartKeys(region, { onNewBoard, onRetry });
  }, [region, onNewBoard, onRetry]);
  return (
    <section ref={setRegion} aria-label="Game" tabIndex={-1} className="outline-none">
      {children}
    </section>
  );
}

/** Shows the screen that the store says is current. */
function Screens({
  createSession,
  statsStore,
  ghostStore,
  online,
}: Pick<AppProps, 'createSession'> & {
  readonly online: OnlineProps;
  readonly statsStore: StatsStore;
  readonly ghostStore: GhostStore;
}): JSX.Element {
  const appStore = useContext(AppStoreContext);
  const screen = useAppStore((s) => s.screen);
  const presetId = useAppStore((s) => s.presetId);
  const seed = useAppStore((s) => s.seed);
  const gameId = useAppStore((s) => s.gameId);
  const finished = useAppStore((s) => s.finished);
  const isRetry = useAppStore((s) => s.isRetry);
  const startGame = useAppStore((s) => s.startGame);
  const newGame = useAppStore((s) => s.newGame);
  const finishGame = useAppStore((s) => s.finishGame);
  const retryGame = useAppStore((s) => s.retryGame);
  const toMenu = useAppStore((s) => s.toMenu);
  const raceGhost = useAppStore((s) => s.raceGhost);
  const startOnline = useAppStore((s) => s.startOnline);
  const finishedRace = useAppStore((s) => s.finishedRace);
  const startRace = useAppStore((s) => s.startRace);
  const finishRace = useAppStore((s) => s.finishRace);

  if (screen === 'playing' && presetId !== null && seed !== null) {
    const preset = presetInfo(presetId);
    return (
      <GameRegion onNewBoard={newGame} onRetry={retryGame}>
        <PlayScreen
          // A new game is a new screen, even when the seed repeats.
          key={gameId}
          presetName={preset.name}
          config={preset.config}
          seed={seed}
          onFinish={(view, result, replayLog) => {
            // Record only when the store took the game: a second report of the same game (StrictMode runs
            // the play screen's effect twice) is refused by the screen table and must not count twice.
            // A retry of the same board is not a new attempt for the statistics (M3-T07, developer decision).
            const accepted = finishGame({ presetId, seed, view, result }, replayLog);
            if (accepted && !isRetry) statsStore.record(presetId, result);
            // Every won game is offered as a ghost, a retry included: the store keeps only a strictly faster
            // win, and a faster run on a board the player knows is still the better run to race (M4-T05).
            if (accepted && result.outcome === 'won' && replayLog !== undefined) {
              ghostStore.offer(presetId, replayLog);
            }
          }}
          onNewGame={newGame}
          onMenu={toMenu}
          {...(createSession === undefined ? {} : { createSession })}
        />
      </GameRegion>
    );
  }
  if (screen === 'result' && finished !== null) {
    return (
      <GameRegion onNewBoard={newGame} onRetry={retryGame}>
        <ResultScreen finished={finished} onNewGame={newGame} onRetry={retryGame} onMenu={toMenu} />
      </GameRegion>
    );
  }
  if (screen === 'race' && presetId !== null && raceGhost !== null) {
    const preset = presetInfo(presetId);
    return (
      <GhostRaceScreen
        // A rematch is a new screen, even when the ghost's seed repeats.
        key={gameId}
        presetName={preset.name}
        mode={raceModeOf(presetId)}
        ghostLog={raceGhost}
        onFinish={(draft, replayLog) => {
          // A second report of the same end (the screen reports once per race, but the app must not trust that)
          // must not offer the run again: the first report moves the store to the result, so a later one is
          // dropped before anything is saved.
          if (appStore?.getState().screen !== 'race') return;
          const newBest =
            draft.you.outcome === 'won' &&
            replayLog !== undefined &&
            ghostStore.offer(presetId, replayLog);
          finishRace({ ...draft, newBest });
        }}
        onMenu={toMenu}
        {...(createSession === undefined ? {} : { createSession })}
      />
    );
  }
  if (screen === 'online') {
    return (
      <OnlineScreen
        serverUrl={online.serverUrl ?? defaultServerUrl()}
        onMenu={toMenu}
        {...(online.createConnection === undefined
          ? {}
          : { createConnection: online.createConnection })}
        {...(online.clock === undefined ? {} : { clock: online.clock })}
      />
    );
  }
  if (screen === 'raceResult' && finishedRace !== null) {
    return (
      <RaceResultScreen
        race={finishedRace}
        onRaceAgain={() => {
          // The ghost of the difficulty now: the player's own run if it was a new best.
          const ghost = ghostStore.best(finishedRace.presetId);
          if (ghost === null || !startRace(finishedRace.presetId, ghost)) toMenu();
        }}
        onMenu={toMenu}
      />
    );
  }
  return (
    <MenuScreen
      onStart={startGame}
      stats={(id) => statsStore.summary(id)}
      ghosts={(id) => {
        const ghost = ghostStore.best(id);
        return ghost === null ? null : ghostTimeMs(ghost);
      }}
      onRaceGhost={(id) => {
        const ghost = ghostStore.best(id);
        if (ghost !== null) startRace(id, ghost);
      }}
      onOnline={() => {
        startOnline();
      }}
    />
  );
}

/**
 * The app: a header with the game name and the theme button, and the screen of the current state of the
 * client (menu, play, result).
 *
 * @param props - Optional store, session factory and stores, for tests.
 * @returns The page.
 * @example
 * ```tsx
 * createRoot(element).render(<App />);
 * ```
 */
export function App({
  store,
  createSession,
  statsStore,
  ghostStore,
  serverUrl,
  createConnection,
  clock,
}: AppProps = {}): JSX.Element {
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [appStore] = useState(() => store ?? createAppStore());
  const [stats] = useState(() => statsStore ?? createStatsStore());
  const [ghosts] = useState(() => ghostStore ?? createGhostStore());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
    <AppStoreContext.Provider value={appStore}>
      <AnnouncerProvider>
        <div className="relative min-h-screen bg-surface text-ink">
          <SkipLink />
          <header className="flex items-center justify-between gap-4 border-b border-cell-hidden bg-raised px-5 py-3">
            <h1 className="text-xl font-bold tracking-tight">Minesweeper</h1>
            <button
              type="button"
              className="rounded-md border border-cell-hidden px-3 py-1 text-sm text-ink-muted hover:text-ink"
              onClick={() => {
                setTheme(nextTheme(theme));
              }}
            >
              Theme: {theme}
            </button>
          </header>
          <main className="mx-auto w-full max-w-6xl px-5 py-6">
            <Screens
              statsStore={stats}
              ghostStore={ghosts}
              online={{
                ...(serverUrl === undefined ? {} : { serverUrl }),
                ...(createConnection === undefined ? {} : { createConnection }),
                ...(clock === undefined ? {} : { clock }),
              }}
              {...(createSession === undefined ? {} : { createSession })}
            />
          </main>
        </div>
      </AnnouncerProvider>
    </AppStoreContext.Provider>
  );
}
