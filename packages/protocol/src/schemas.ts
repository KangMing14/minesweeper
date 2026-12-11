// The building blocks of the messages: ids, the board config and the two shapes of a game view. Zod 4.
// Nothing is imported from the engine except types (ADR-001, spec 4.1): the rules below repeat what
// `validateBoardConfig` and the engine's `GameView` say, and tests compare them with the engine.
import { z } from 'zod';
import { MAX_BOARD_SIDE, MAX_CELLS } from './limits.js';
import type { FinishedGameView, LiveGameView } from './types.js';

/**
 * A cell index on the wire: a whole number from 0 to the last cell of the biggest legal board.
 *
 * @internal
 */
export const CellIndexSchema = z
  .int()
  .min(0)
  .max(MAX_CELLS - 1);

/**
 * A time in whole milliseconds, never negative.
 *
 * @internal
 */
export const MillisecondsSchema = z.int().min(0);

/**
 * The three actions a player can send: the wire form of the web client's `PlayerAction`.
 *
 * @internal
 */
export const PlayerActionSchema = z.strictObject({
  type: z.enum(['reveal', 'flag', 'chord']),
  index: CellIndexSchema,
});

/**
 * A board size and mine count, with the bounds of the engine's `validateBoardConfig`: sides from 1 to 100
 * and `mineCount` from 0 to `width * height - 1`.
 *
 * @internal
 */
export const BoardConfigSchema = z
  .strictObject({
    width: z.int().min(1).max(MAX_BOARD_SIDE),
    height: z.int().min(1).max(MAX_BOARD_SIDE),
    mineCount: z.int().min(0),
  })
  .refine((config) => config.mineCount <= config.width * config.height - 1, {
    error: 'mineCount must be from 0 to width * height - 1',
    path: ['mineCount'],
  });

// The two view schemas are typed with the engine's own types (see `types.ts`), not with what Zod infers:
// Zod writes `exposedMines?: number[] | undefined` and mutable arrays, which do not fit `GameView` under
// `exactOptionalPropertyTypes`. The cast is safe because Zod 4 leaves an absent optional key absent, and
// `engine-compat.test.ts` checks real engine views against both schemas.
const CellViewSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('hidden') }),
  z.strictObject({ state: z.literal('flagged') }),
  z.strictObject({ state: z.literal('revealed'), value: z.int().min(0).max(8) }),
]);

const viewFields = {
  width: z.int().min(1).max(MAX_BOARD_SIDE),
  height: z.int().min(1).max(MAX_BOARD_SIDE),
  status: z.enum(['ready', 'playing', 'won', 'lost']),
  cells: z.array(CellViewSchema).max(MAX_CELLS),
  revealedCount: z.int().min(0).max(MAX_CELLS),
  flagCount: z.int().min(0).max(MAX_CELLS),
  minesRemaining: z.int().min(-MAX_CELLS).max(MAX_CELLS),
};

/**
 * A view in a frame sent before the match result is final: it has no `exposedMines` and no `explodedMine`,
 * at any status, because a view may only carry the layout when the match has ended (D-14, ADR-017, ADR-018).
 * Used by `started` and, from M6, by the resume snapshot.
 *
 * @example
 * ```ts
 * const view = LiveGameViewSchema.parse(JSON.parse(text));
 * view.exposedMines; // compile error: a live view has no layout
 * ```
 */
export const LiveGameViewSchema = z
  .strictObject(viewFields)
  .refine((view) => view.cells.length === view.width * view.height, {
    error: 'cells must have width * height entries',
    path: ['cells'],
  }) as unknown as z.ZodType<LiveGameView>;

/**
 * A view in the `result` frame, where the layout of the board is released to a player (ADR-017). It may
 * carry `exposedMines`, ascending and inside the board, at any status: the player cut off by the other
 * player's win still has a game in progress when the match ends, and the layout comes from the match's
 * board. It may carry `explodedMine` only with the status `'lost'` and only as an entry of `exposedMines`
 * (ADR-018).
 *
 * @example
 * ```ts
 * const view = FinishedGameViewSchema.parse(JSON.parse(text));
 * view.explodedMine; // number | undefined
 * ```
 */
export const FinishedGameViewSchema = z
  .strictObject({
    ...viewFields,
    exposedMines: z.array(CellIndexSchema).optional(),
    explodedMine: CellIndexSchema.optional(),
  })
  .superRefine((view, ctx) => {
    const total = view.width * view.height;
    if (view.cells.length !== total) {
      ctx.addIssue({
        code: 'custom',
        path: ['cells'],
        message: 'cells must have width * height entries',
      });
    }
    const mines = view.exposedMines;
    if (mines !== undefined) {
      mines.forEach((mine, i) => {
        if (mine >= total) {
          ctx.addIssue({
            code: 'custom',
            path: ['exposedMines', i],
            message: 'mine is outside the board',
          });
        } else if (i > 0 && mine <= (mines[i - 1] ?? -1)) {
          ctx.addIssue({
            code: 'custom',
            path: ['exposedMines', i],
            message: 'mines must be ascending and distinct',
          });
        }
      });
    }
    const exploded = view.explodedMine;
    if (exploded !== undefined) {
      if (view.status !== 'lost') {
        ctx.addIssue({
          code: 'custom',
          path: ['explodedMine'],
          message: 'explodedMine needs status lost',
        });
      }
      if (mines === undefined || !mines.includes(exploded)) {
        ctx.addIssue({
          code: 'custom',
          path: ['explodedMine'],
          message: 'explodedMine must be one of exposedMines',
        });
      }
    }
  }) as unknown as z.ZodType<FinishedGameView>;
