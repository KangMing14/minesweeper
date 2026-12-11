import { z } from 'zod';
import { BoardConfigSchema, CellIndexSchema, MillisecondsSchema } from './schemas.js';
import { MAX_REPLAY_LOG_COMMANDS } from './limits.js';

/**
 * Plain-data mirror of the engine's `ReplayLog` (ADR-002): version 1, a board config, a uint32 seed and the
 * commands that took effect. It is never looser than the engine's `validateReplayLog`: the same version,
 * seed range, config bounds, command limit, index range and non-decreasing `t`. It is stricter about unknown
 * keys on the log and on the config (rejected). An unknown key on a command is stripped, because the engine
 * ignores it and `Game.log()` drops it (M2-T09).
 *
 * @remarks A log that passes can still fail `replay`: whether the board has room for a safe opening, and
 * whether every command is accepted by the game, are decided by playing it (`InvalidReplayError`).
 *
 * @example
 * ```ts
 * const log = ReplayLogSchema.parse(JSON.parse(text));
 * const game = replay(log); // from @minesweeper/engine
 * ```
 */
export const ReplayLogSchema = z
  .strictObject({
    version: z.literal(1),
    config: BoardConfigSchema,
    seed: z.int().min(0).max(4_294_967_295),
    commands: z
      .array(
        z.object({
          type: z.enum(['reveal', 'flag', 'chord']),
          index: CellIndexSchema,
          t: MillisecondsSchema,
        }),
      )
      .max(MAX_REPLAY_LOG_COMMANDS),
  })
  .superRefine((log, ctx) => {
    const total = log.config.width * log.config.height;
    let last = 0; // the opening counts as t = 0, as in the engine
    log.commands.forEach((command, i) => {
      if (command.index >= total) {
        ctx.addIssue({
          code: 'custom',
          path: ['commands', i, 'index'],
          message: 'index is outside the board',
        });
      }
      if (command.t < last) {
        ctx.addIssue({
          code: 'custom',
          path: ['commands', i, 't'],
          message: 't is lower than the one before',
        });
      }
      last = command.t;
    });
  });
