import type { GameMode, ModeId, Prng } from '@minesweeper/engine';
import { RaceMode } from '@minesweeper/engine';
import type { ServerClock, TimerHandle, Timers } from './clock.js';
import { MatchError } from './errors.js';
import { Match } from './match.js';
import type { MatchPlayer } from './types.js';

/**
 * The characters of a join code: the capital letters and the digits 2 to 9 without `I`, `L`, `O`, `0` and
 * `1`, which look alike on a phone or read aloud. 31 characters, so a 6-character code has about 887
 * million values.
 */
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** How many characters a join code has. */
export const JOIN_CODE_LENGTH = 6;

/** How many codes `create` tries before it gives up. A collision is rare, so more than a few means trouble. */
const MAX_CODE_ATTEMPTS = 20;

const DEFAULT_FINISHED_TTL_MS = 5 * 60_000;

/** Makes the rules of a match for a mode id and a difficulty, or throws `MatchError`. */
export type ModeFactory = (modeId: ModeId, preset: string) => GameMode;

/**
 * The default: a two-player race on the named difficulty. Every match gets its own `RaceMode`, because a
 * mode scores the unfinished games that it built and no others (`ModeGames`). The registry's one `'race'`
 * instance is the ranked board (ADR-010) and is for ranked matches (M8); a match that is told a difficulty
 * builds its own.
 */
const raceModeFactory: ModeFactory = (modeId, preset) => {
  if (modeId !== 'race') {
    throw new MatchError('unsupported-mode', `only a race can be a match, got "${String(modeId)}"`);
  }
  try {
    return new RaceMode(preset as ConstructorParameters<typeof RaceMode>[0]);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new MatchError('unknown-preset', `the difficulty "${String(preset)}" does not exist`);
    }
    throw error;
  }
};

/** What a `MatchManager` needs. Time, randomness and the mode factory are given so tests control them. */
export interface MatchManagerOptions {
  /** Where matches read the time. */
  readonly clock: ServerClock;
  /** The timers for countdowns and for removing finished matches. */
  readonly timers: Timers;
  /** The source of join codes and seeds. `crypto.randomInt` in the server, a script in tests. */
  readonly rng: Prng;
  /** How long a countdown lasts, in milliseconds. Default 3000. */
  readonly countdownMs?: number;
  /** How long a finished match stays in the manager, in milliseconds. Default 5 minutes. */
  readonly finishedTtlMs?: number;
  /** Builds the rules of a match. Default: a race on the named preset. */
  readonly createMode?: ModeFactory;
}

interface Entry {
  readonly match: Match;
  readonly stopListening: () => void;
  ttl: TimerHandle | undefined;
}

/**
 * Every match that is alive, in memory (no Redis, no database: M5). It makes matches with a join code,
 * finds them by code and removes finished ones after a time to live.
 *
 * @example
 * ```ts
 * const manager = new MatchManager({ clock: new SystemClock(), timers: systemTimers, rng });
 * const match = manager.create('race', 'beginner');
 * manager.join(match.code, { id: 'a' });
 * ```
 */
export class MatchManager {
  readonly #entries = new Map<string, Entry>();
  readonly #clock: ServerClock;
  readonly #timers: Timers;
  readonly #rng: Prng;
  readonly #countdownMs: number | undefined;
  readonly #finishedTtlMs: number;
  readonly #createMode: ModeFactory;

  /** Makes an empty manager. Throws `RangeError` for a time to live that is not a number from 0, or a bad countdown. */
  constructor(options: MatchManagerOptions) {
    const ttl = options.finishedTtlMs ?? DEFAULT_FINISHED_TTL_MS;
    if (!Number.isFinite(ttl) || ttl < 0) {
      throw new RangeError(`finishedTtlMs: expected a number from 0, got ${String(ttl)}`);
    }
    const { countdownMs } = options;
    if (countdownMs !== undefined && (!Number.isSafeInteger(countdownMs) || countdownMs <= 0)) {
      throw new RangeError(
        `countdownMs: expected a positive whole number, got ${String(countdownMs)}`,
      );
    }
    this.#clock = options.clock;
    this.#timers = options.timers;
    this.#rng = options.rng;
    this.#countdownMs = countdownMs;
    this.#finishedTtlMs = ttl;
    this.#createMode = options.createMode ?? raceModeFactory;
  }

  /** How many matches are alive. */
  get size(): number {
    return this.#entries.size;
  }

  /**
   * Makes a match in the lobby with a new join code and a new seed.
   *
   * @throws `MatchError`: `unsupported-mode`, `unknown-preset`, or `no-free-code`.
   */
  create(modeId: ModeId, preset: string): Match {
    const mode = this.#createMode(modeId, preset);
    const code = this.#newCode();
    const seed = this.#rng.nextUint32();
    const match = new Match({
      code,
      mode,
      seed,
      clock: this.#clock,
      timers: this.#timers,
      ...(this.#countdownMs === undefined ? {} : { countdownMs: this.#countdownMs }),
    });
    const entry: Entry = {
      match,
      ttl: undefined,
      stopListening: match.subscribe((event) => {
        if (event.type !== 'finished') return;
        entry.ttl = this.#timers.set(() => {
          this.remove(code);
        }, this.#finishedTtlMs);
      }),
    };
    this.#entries.set(code, entry);
    return match;
  }

  /**
   * Adds a player to the match with this code. The code is read case-insensitively, without surrounding space.
   *
   * @throws `MatchError`: `unknown-code`, `match-full`, `already-joined`, `illegal-state`.
   */
  join(code: string, player: MatchPlayer): Match {
    const entry = this.#find(code);
    if (entry === undefined) throw new MatchError('unknown-code', 'no match has that code');
    entry.match.join(player);
    return entry.match;
  }

  /** The match with this code, or `undefined`. */
  get(code: string): Match | undefined {
    return this.#find(code)?.match;
  }

  /** Removes a match and cancels its timers. Returns whether there was one. */
  remove(code: string): boolean {
    const key = normalize(code);
    const entry = key === undefined ? undefined : this.#entries.get(key);
    if (key === undefined || entry === undefined) return false;
    if (entry.ttl !== undefined) this.#timers.clear(entry.ttl);
    entry.stopListening();
    entry.match.dispose();
    this.#entries.delete(key);
    return true;
  }

  /** Removes every match, so that nothing is left running. For shutdown and for tests. */
  dispose(): void {
    for (const code of [...this.#entries.keys()]) this.remove(code);
  }

  #find(code: string): Entry | undefined {
    const key = normalize(code);
    return key === undefined ? undefined : this.#entries.get(key);
  }

  #newCode(): string {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      let code = '';
      for (let i = 0; i < JOIN_CODE_LENGTH; i++) {
        code += JOIN_CODE_ALPHABET.charAt(this.#rng.nextInt(JOIN_CODE_ALPHABET.length));
      }
      if (!this.#entries.has(code)) return code;
    }
    throw new MatchError(
      'no-free-code',
      `no unused join code after ${String(MAX_CODE_ATTEMPTS)} tries`,
    );
  }
}

/** A code as the manager keys it: trimmed and upper case. `undefined` for something that is not a string. */
function normalize(code: unknown): string | undefined {
  return typeof code === 'string' ? code.trim().toUpperCase() : undefined;
}
