// M3-T05 (M4-T05: the ghost race). The screen flow of the client as data: which screen follows which event. An enum plus a table is
// enough on the client (ARCHITECTURE.md, "Design patterns": State is for the match lifecycle on the server).

/**
 * The screens of the client: the three of solo play, the two of the ghost race (M4-T05) and the online race
 * (M5-T07). `race` covers the countdown and the race itself, which are phases of one screen and not separate
 * states; `online` covers the whole of an online match (connecting, lobby, countdown, race, result) for the same
 * reason, and because the connection that those phases share is a live object that does not belong in a store.
 */
export const SCREENS = ['menu', 'playing', 'result', 'race', 'raceResult', 'online'] as const;

/** A screen of the client. */
export type Screen = (typeof SCREENS)[number];

/** Everything that can move the client from one screen to another. */
export const SCREEN_EVENTS = [
  'start',
  'finish',
  'newGame',
  'retry',
  'toMenu',
  'startRace',
  'finishRace',
  'startOnline',
] as const;

/** Something that moves the client from one screen to another. */
export type ScreenEvent = (typeof SCREEN_EVENTS)[number];

/**
 * The transition table. A pair that is not listed is not allowed. `Object.hasOwn` guards the lookups below, so
 * a name such as `constructor` from untyped input is never read from the prototype.
 */
const TABLE: Readonly<Record<Screen, Readonly<Partial<Record<ScreenEvent, Screen>>>>> = {
  menu: { start: 'playing', startRace: 'race', startOnline: 'online' },
  playing: { finish: 'result', newGame: 'playing', retry: 'playing', toMenu: 'menu' },
  result: { newGame: 'playing', retry: 'playing', toMenu: 'menu' },
  race: { finishRace: 'raceResult', toMenu: 'menu' },
  raceResult: { startRace: 'race', toMenu: 'menu' },
  online: { toMenu: 'menu' },
};

/**
 * Gives the screen that follows `event` on `from`, or `undefined` when the table does not allow it.
 *
 * @param from - The screen that is showing.
 * @param event - What happened.
 * @returns The next screen, or `undefined` for a transition that is refused.
 * @example
 * ```ts
 * nextScreen('menu', 'start'); // 'playing'
 * nextScreen('menu', 'finish'); // undefined
 * ```
 */
export function nextScreen(from: Screen, event: ScreenEvent): Screen | undefined {
  if (!Object.hasOwn(TABLE, from)) return undefined;
  const row = TABLE[from];
  return Object.hasOwn(row, event) ? row[event] : undefined;
}
