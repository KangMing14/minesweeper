import type { BoardConfig, CellIndex, CellView, GameStatus, GameView } from '@minesweeper/engine';
import type { DeltaEvent, FinishedGameView, LiveGameView } from '@minesweeper/protocol';

const HIDDEN = 0;
const REVEALED = 1;
const FLAGGED = 2;

const HIDDEN_VIEW: CellView = Object.freeze({ state: 'hidden' });
const FLAGGED_VIEW: CellView = Object.freeze({ state: 'flagged' });
const REVEALED_VIEWS: readonly CellView[] = Object.freeze(
  Array.from({ length: 9 }, (_, value) => Object.freeze({ state: 'revealed' as const, value })),
);

/** A flag this client placed that the server has not answered yet. */
interface PendingFlag {
  readonly seq: number;
  readonly index: CellIndex;
}

/**
 * The player's board as a client can know it: the view of `started`, kept up to date with the events of
 * each `delta`. It is what a `RemoteSession` shows through `view()`.
 *
 * @remarks
 * **No layout.** The mirror is built from a `LiveGameView` and from `DeltaEvent`s, which carry no mine
 * position, so it has no `exposedMines` and no `explodedMine` and cannot derive them (D-14, ADR-017,
 * ADR-018). They arrive only in the final view of the `result` frame, which `adopt` takes and `view()` then
 * returns unchanged, so the board has one rendering path for a local and a remote game.
 *
 * **Flags are applied at once.** A flag is not hidden information, so `flagLocally` shows it before the
 * server has answered. The mirror keeps two layers, the cells as the server has told them and the flags
 * that were placed here and not yet acknowledged, and shows the server's cells with those flags on top.
 * An acknowledgement drops the pending flags up to its `seq`; what the server did with them is then in
 * the events it came with. So a confirmed flag is shown once, and a flag that the server did not accept
 * (an earlier pipelined reveal opened the cell) goes away.
 *
 * @example
 * ```ts
 * const mirror = new ViewMirror(config, started.view);
 * mirror.flagLocally(1, 12); // a FlagToggled event to announce, and cell 12 shows a flag
 * const announce = mirror.apply(ack.ackSeq, ack.events); // the events to announce for this delta
 * mirror.view().revealedCount;
 * ```
 */
export class ViewMirror {
  readonly #width: number;
  readonly #height: number;
  readonly #mineCount: number;
  readonly #states: Uint8Array;
  readonly #values: Uint8Array;
  #status: GameStatus;
  #pending: PendingFlag[] = [];
  #final: GameView | undefined;
  #cache: GameView | undefined;

  /**
   * @param config - The board of the match, from `started`.
   * @param start - The live view of `started`: the opening is already revealed.
   */
  constructor(config: BoardConfig, start: LiveGameView) {
    this.#width = config.width;
    this.#height = config.height;
    this.#mineCount = config.mineCount;
    const count = config.width * config.height;
    this.#states = new Uint8Array(count);
    this.#values = new Uint8Array(count);
    this.#status = start.status;
    start.cells.forEach((cell, index) => {
      if (index >= count) return;
      if (cell.state === 'revealed') {
        this.#states[index] = REVEALED;
        this.#values[index] = cell.value;
      } else if (cell.state === 'flagged') {
        this.#states[index] = FLAGGED;
      }
    });
  }

  /**
   * The board to show: a new frozen snapshot after a change, the same object while nothing changes.
   * After `adopt`, the server's final view, unchanged.
   */
  view(): GameView {
    if (this.#final !== undefined) return this.#final;
    this.#cache ??= this.#build();
    return this.#cache;
  }

  /**
   * Places a flag here before the server has answered, as `flag` would on the server: a hidden cell gets
   * one, a flagged cell loses it, a revealed cell is left alone.
   *
   * @param seq - The sequence number of the `flag` command that was sent, to match its acknowledgement.
   * @param index - The cell.
   * @returns The event to announce, or `undefined` when the flag changes nothing here (a revealed cell, an
   * index outside the board, a finished game).
   */
  flagLocally(seq: number, index: CellIndex): DeltaEvent | undefined {
    if (!this.#accepts(index)) return undefined;
    const display = this.#display();
    if (display[index] === REVEALED) return undefined;
    this.#pending.push({ seq, index });
    this.#cache = undefined;
    return { type: 'flagToggled', index, flagged: display[index] !== FLAGGED };
  }

  /**
   * Applies one acknowledged `delta`.
   *
   * @param ackSeq - The `ackSeq` of the delta: every flag placed here up to it has been answered.
   * @param events - The delta's events, which belong to one command.
   * @returns The events to announce, in order: the server's events for what is new, and a `flagToggled` for a
   * flag that shows differently now than before the delta (a flag the server did not accept goes away; one
   * that it accepted, and that was already shown, is not announced again).
   */
  apply(ackSeq: number, events: readonly DeltaEvent[]): DeltaEvent[] {
    if (this.#final !== undefined) return [];
    const before = this.#display();
    this.#pending = this.#pending.filter((flag) => flag.seq > ackSeq);
    const announce: DeltaEvent[] = [];
    let ended = false;
    for (const event of events) {
      switch (event.type) {
        case 'cellsRevealed': {
          const cells = event.cells.filter((cell) => this.#contains(cell.index));
          for (const cell of cells) {
            this.#states[cell.index] = REVEALED;
            this.#values[cell.index] = cell.value;
          }
          if (cells.length > 0) {
            this.#begin();
            announce.push({ type: 'cellsRevealed', cells });
          }
          break;
        }
        case 'flagToggled':
          if (this.#contains(event.index) && this.#states[event.index] !== REVEALED) {
            this.#states[event.index] = event.flagged ? FLAGGED : HIDDEN;
            this.#begin();
          }
          break;
        case 'gameWon':
        case 'gameLost':
          this.#status = event.type === 'gameWon' ? 'won' : 'lost';
          ended = true;
          announce.push(event);
          break;
      }
    }
    // The server refuses every command after the end, so a flag still waiting will never be answered.
    if (ended) this.#pending = [];
    this.#cache = undefined;
    if (!ended) {
      const after = this.#display();
      for (let index = 0; index < after.length; index += 1) {
        const was = before[index] === FLAGGED;
        const is = after[index] === FLAGGED;
        if (was !== is && after[index] !== REVEALED) {
          announce.push({ type: 'flagToggled', index, flagged: is });
        }
      }
    }
    return announce;
  }

  /**
   * Takes the final view of the `result` frame. From then on `view()` returns it unchanged and the mirror
   * ignores events and local flags: the match is over.
   *
   * @param view - The recipient's own final view, which may carry `exposedMines` and `explodedMine`.
   */
  adopt(view: FinishedGameView): void {
    this.#final = view;
    this.#pending = [];
  }

  /** The first command that takes effect moves `ready` to `playing`, as in the engine. */
  #begin(): void {
    if (this.#status === 'ready') this.#status = 'playing';
  }

  #contains(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < this.#states.length;
  }

  #accepts(index: number): boolean {
    return (
      this.#final === undefined &&
      this.#status !== 'won' &&
      this.#status !== 'lost' &&
      this.#contains(index)
    );
  }

  /** The cell states to show: the server's, with the flags that wait for an answer toggled on top. */
  #display(): Uint8Array {
    const display = this.#states.slice();
    for (const { index } of this.#pending) {
      if (display[index] === HIDDEN) display[index] = FLAGGED;
      else if (display[index] === FLAGGED) display[index] = HIDDEN;
    }
    return display;
  }

  #build(): GameView {
    const display = this.#display();
    let revealedCount = 0;
    let flagCount = 0;
    const cells: CellView[] = new Array<CellView>(display.length);
    for (let index = 0; index < display.length; index += 1) {
      const state = display[index];
      if (state === REVEALED) {
        revealedCount += 1;
        cells[index] = REVEALED_VIEWS[this.#values[index] ?? 0] ?? HIDDEN_VIEW;
      } else if (state === FLAGGED) {
        flagCount += 1;
        cells[index] = FLAGGED_VIEW;
      } else {
        cells[index] = HIDDEN_VIEW;
      }
    }
    const status: GameStatus =
      this.#status === 'ready' && this.#pending.length > 0 ? 'playing' : this.#status;
    return Object.freeze({
      width: this.#width,
      height: this.#height,
      status,
      cells: Object.freeze(cells),
      revealedCount,
      flagCount,
      minesRemaining: this.#mineCount - flagCount,
    });
  }
}
