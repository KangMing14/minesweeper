import type { LobbyPlayer } from './types.js';

/** The most players a match holds. A race is one against one. */
export const MAX_PLAYERS = 2;

/**
 * Who is in the match and who is ready, in join order. Internal: it is shared by the states, which is why
 * it is a class of its own and not a field of `Match`. The order never changes, because the result lists
 * players by it (`winnerIndex` is a position in this list).
 */
export class Roster {
  readonly #slots: { id: string; ready: boolean }[] = [];

  /** How many players are in. */
  get size(): number {
    return this.#slots.length;
  }

  /** Whether a player with this id is in. */
  has(id: string): boolean {
    return this.indexOf(id) >= 0;
  }

  /** The position of a player in join order, or -1. */
  indexOf(id: string): number {
    return this.#slots.findIndex((slot) => slot.id === id);
  }

  /** Adds a player who is not ready. The caller has checked the limit and the duplicate. */
  add(id: string): void {
    this.#slots.push({ id, ready: false });
  }

  /** Whether this player is ready. False for someone who is not in. */
  isReady(id: string): boolean {
    return this.#slots.find((slot) => slot.id === id)?.ready ?? false;
  }

  /** Marks a player ready. Does nothing for someone who is not in. */
  markReady(id: string): void {
    const slot = this.#slots.find((s) => s.id === id);
    if (slot !== undefined) slot.ready = true;
  }

  /** True when the match is full and everybody is ready. */
  allReady(): boolean {
    return this.#slots.length === MAX_PLAYERS && this.#slots.every((slot) => slot.ready);
  }

  /** The ids in join order. */
  ids(): readonly string[] {
    return this.#slots.map((slot) => slot.id);
  }

  /** A frozen copy for readers, so nobody can change the roster through it. */
  snapshot(): readonly LobbyPlayer[] {
    return Object.freeze(
      this.#slots.map((slot) => Object.freeze({ id: slot.id, ready: slot.ready })),
    );
  }
}
