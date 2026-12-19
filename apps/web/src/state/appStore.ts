import { PRESETS } from '@minesweeper/engine';
import type {
  BoardConfig,
  GameResult,
  GameView,
  MatchOutcome,
  PlayerResult,
  ReplayLog,
} from '@minesweeper/engine';
import { createContext, useContext } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import { randomSeed } from './seed.js';
import { nextScreen, type Screen, type ScreenEvent } from './screenFlow.js';

// M3-T05. The state of the client that is not the game itself: which screen is showing, which board comes
// next, and the game that just ended. The running game lives in the play screen's `GameSession`, never here.

/** The name of one of the engine's presets. */
export type PresetId = keyof typeof PRESETS;

/** A game that has ended: what the result screen shows. Copied out of the session, so it outlives it. */
export interface FinishedGame {
  /** The preset that was played. */
  readonly presetId: PresetId;
  /** The seed of the board. */
  readonly seed: number;
  /** The final view, with the mines exposed (a solo game exposes its own mines, `CLAUDE.md` rule 8). */
  readonly view: GameView;
  /** The result record of the engine. */
  readonly result: GameResult;
}

/**
 * A ghost race that has ended (M4-T05): who won and why, both sides' results and the player's final board.
 * Copied out of the race screen, so it outlives it.
 */
export interface FinishedRace {
  /** The preset that was raced. */
  readonly presetId: PresetId;
  /** The seed of the board: the ghost's own. */
  readonly seed: number;
  /** What `RaceMode.decide` said, with the player first (`winnerIndex` 0 is the player, 1 the ghost). */
  readonly outcome: MatchOutcome;
  /** The player's result. Unfinished (the ghost came first, or the game is stuck) is a did-not-finish. */
  readonly you: PlayerResult;
  /** The ghost's result. */
  readonly ghost: PlayerResult;
  /**
   * The player's final view. It carries `exposedMines` only if the player's own game ended (a local ghost
   * race has no opponent who could use the layout, ADR-010).
   */
  readonly view: GameView;
  /** Whether the player's game could not go on because it reached the engine's command limit. */
  readonly stuck: boolean;
  /** Whether the player's run is now the ghost of this difficulty. */
  readonly newBest: boolean;
}

/** What the store holds, and the only ways to change it. */
export interface AppState {
  /** The screen that is showing. */
  readonly screen: Screen;
  /** The preset of the current or last game; `null` on the menu. */
  readonly presetId: PresetId | null;
  /** The seed of the current game; `null` on the menu. */
  readonly seed: number | null;
  /** Counts the games started, so a new board is a new screen even when the seed repeats. */
  readonly gameId: number;
  /** The game that just ended, while the result screen shows; otherwise `null`. */
  readonly finished: FinishedGame | null;
  /**
   * Whether the current game is a retry of a board that the player already started (M3-T07): `retryGame`
   * sets it, and it stays set through further retries of that board and through the result screen. A new
   * board, the menu and a new `startGame` clear it. It is a flag and not a comparison of seeds, so a new
   * board that draws the same seed again is not a retry. The statistics leave retries out.
   */
  readonly isRetry: boolean;
  /**
   * The replay log of the last game that finished (M3-T06), kept for ghosts (M4). Unlike `finished` it
   * survives a new board, a retry and the menu, and the next finished game replaces it. `null` before any
   * game has finished, or when the finished game came without a log.
   */
  readonly lastReplayLog: ReplayLog | null;
  /** The ghost that the current race is run against (M4-T05); `null` outside a race. */
  readonly raceGhost: ReplayLog | null;
  /** The race that just ended, while its result shows; otherwise `null`. */
  readonly finishedRace: FinishedRace | null;
  /**
   * Menu or race result to race, on the ghost's own board: the seed is the log's and none is drawn. Refused
   * (`false`, nothing changes) for an unknown preset or a log whose board is not that preset's.
   */
  startRace(presetId: PresetId, ghost: ReplayLog): boolean;
  /**
   * Menu to the online race (M5-T07). The online screen keeps its own phases and its connection; the store
   * holds no game for it. Returns `false` and changes nothing if refused.
   */
  startOnline(): boolean;
  /** Race to race result, with the race that ended. Returns `false` if refused, and keeps the first result. */
  finishRace(race: FinishedRace): boolean;
  /** Menu to playing, on the given preset, with a new seed. Returns `false` and changes nothing if refused. */
  startGame(presetId: PresetId): boolean;
  /** Playing or result to playing: the same preset, a new seed. Returns `false` if refused. */
  newGame(): boolean;
  /**
   * Playing to result, with the game that ended and, if the session has one, its replay log. Returns `false`
   * if refused, and then keeps the old state, the old log included.
   */
  finishGame(game: FinishedGame, replayLog?: ReplayLog): boolean;
  /**
   * Playing or result to playing: the same preset and the same seed, so the board is identical. `gameId`
   * still rises, which is what gives the play screen a fresh session. Draws no seed. Returns `false` if
   * refused.
   */
  retryGame(): boolean;
  /** Playing or result to the menu. Returns `false` if refused. */
  toMenu(): boolean;
}

/** The store of the client. */
export type AppStore = StoreApi<AppState>;

/** Options of `createAppStore`. */
export interface AppStoreOptions {
  /** Where seeds come from. Defaults to `randomSeed`; tests give a fixed source. */
  readonly newSeed?: () => number;
}

const isPresetId = (value: unknown): value is PresetId =>
  typeof value === 'string' && Object.hasOwn(PRESETS, value);

const sameBoard = (a: BoardConfig, b: BoardConfig): boolean =>
  a.width === b.width && a.height === b.height && a.mineCount === b.mineCount;

/**
 * Makes the store of the client. Every action goes through the screen table (`nextScreen`): one that the table
 * does not allow returns `false` and leaves the state exactly as it was.
 *
 * @param options - Optional seed source.
 * @returns A new store, on the menu.
 * @example
 * ```ts
 * const store = createAppStore();
 * store.getState().startGame('beginner'); // true, screen is now 'playing'
 * ```
 */
export function createAppStore(options: AppStoreOptions = {}): AppStore {
  const newSeed = options.newSeed ?? randomSeed;
  return createStore<AppState>()((set, get) => {
    /** Applies `event` if the table allows it; `patch` is only called, and a seed only drawn, then. */
    const move = (event: ScreenEvent, patch: (state: AppState) => Partial<AppState>): boolean => {
      const state = get();
      const to = nextScreen(state.screen, event);
      if (to === undefined) return false;
      set({ ...patch(state), screen: to });
      return true;
    };
    return {
      screen: 'menu',
      presetId: null,
      seed: null,
      gameId: 0,
      finished: null,
      isRetry: false,
      lastReplayLog: null,
      raceGhost: null,
      finishedRace: null,
      startRace: (presetId, ghost) =>
        isPresetId(presetId) &&
        sameBoard(ghost.config, PRESETS[presetId]) &&
        move('startRace', (s) => ({
          presetId,
          seed: ghost.seed,
          gameId: s.gameId + 1,
          raceGhost: ghost,
          finishedRace: null,
          finished: null,
          isRetry: false,
        })),
      startOnline: () =>
        move('startOnline', () => ({
          presetId: null,
          seed: null,
          finished: null,
          isRetry: false,
          raceGhost: null,
          finishedRace: null,
        })),
      finishRace: (race) => move('finishRace', () => ({ finishedRace: race })),
      startGame: (presetId) =>
        isPresetId(presetId) &&
        move('start', (s) => ({
          presetId,
          seed: newSeed(),
          gameId: s.gameId + 1,
          finished: null,
          isRetry: false,
          raceGhost: null,
          finishedRace: null,
        })),
      newGame: () =>
        get().presetId !== null &&
        move('newGame', (s) => ({
          seed: newSeed(),
          gameId: s.gameId + 1,
          finished: null,
          isRetry: false,
        })),
      finishGame: (game, replayLog) =>
        move('finish', () => ({ finished: game, lastReplayLog: replayLog ?? null })),
      retryGame: () =>
        get().presetId !== null &&
        move('retry', (s) => ({ gameId: s.gameId + 1, finished: null, isRetry: true })),
      toMenu: () =>
        move('toMenu', () => ({
          presetId: null,
          seed: null,
          finished: null,
          isRetry: false,
          raceGhost: null,
          finishedRace: null,
        })),
    };
  });
}

/** Gives the store to the screens. `App` provides it; a screen never creates one. */
export const AppStoreContext = createContext<AppStore | null>(null);

/**
 * Reads a part of the state of the client's store, and re-renders when it changes.
 *
 * @param selector - Picks what the component needs.
 * @returns The selected value.
 * @example
 * ```tsx
 * const screen = useAppStore((s) => s.screen);
 * ```
 */
export function useAppStore<T>(selector: (state: AppState) => T): T {
  const store = useContext(AppStoreContext);
  if (store === null)
    throw new Error('useAppStore must be used inside an AppStoreContext provider.');
  return useStore(store, selector);
}
