import { describe, expect, it } from 'vitest';
import { PRESETS, createGame, createPrng } from '@minesweeper/engine';
import type { GameEvent, GameView } from '@minesweeper/engine';
import { DeltaEventSchema, FinishedGameViewSchema, LiveGameViewSchema } from './index.js';
import type { DeltaEvent, FinishedGameView, LiveGameView } from './index.js';

// Compile-time checks (they are run by `pnpm typecheck:tests`): what the schemas produce can be used where
// the engine wants a `GameView`, so the board has one rendering path for a local and a remote game (ADR-018).
const asEngineView = (view: LiveGameView | FinishedGameView): GameView => view;
// A `GameEvent` other than `gameLost` is a `DeltaEvent` as it is.
const asDeltaEvent = (event: Exclude<GameEvent, { type: 'gameLost' }>): DeltaEvent => event;

/** The engine event as it may travel in a delta: a loss loses its mine index. */
const toDeltaEvent = (event: GameEvent): unknown =>
  event.type === 'gameLost' ? { type: 'gameLost', t: event.t } : event;

describe('the schemas accept what the engine really produces', () => {
  it('has type-level compatibility with the engine', () => {
    expect(typeof asEngineView).toBe('function');
    expect(typeof asDeltaEvent).toBe('function');
  });

  it('every view and event of 150 random games on every preset, 60 random commands each', () => {
    const presets = [PRESETS.beginner, PRESETS.intermediate, PRESETS.expert];
    let finished = 0;
    let lost = 0;
    let withExploded = 0;
    for (let n = 0; n < 150; n++) {
      const config = presets[n % 3] ?? PRESETS.beginner;
      const prng = createPrng(n * 7919 + 1);
      const game = createGame(config, n);
      game.subscribe((event) => {
        expect(DeltaEventSchema.safeParse(toDeltaEvent(event)).success).toBe(true);
        // The engine's own loss event names a mine; a delta must not be able to carry it.
        if (event.type === 'gameLost')
          expect(DeltaEventSchema.safeParse(event).success).toBe(false);
      });
      let t = 0;
      for (let step = 0; step < 60; step++) {
        const total = config.width * config.height;
        const type = (['reveal', 'reveal', 'flag', 'chord'] as const)[prng.nextInt(4)] ?? 'reveal';
        game.apply({ type, index: prng.nextInt(total), t: (t += prng.nextInt(50)) });
        const view = game.view();
        if (view.status === 'won' || view.status === 'lost') {
          finished++;
          expect(FinishedGameViewSchema.safeParse(view).success).toBe(true);
          // The same view without the layout is what a player may see before the match ends.
          const live: Record<string, unknown> = { ...view };
          delete live['exposedMines'];
          delete live['explodedMine'];
          expect(LiveGameViewSchema.safeParse(live).success).toBe(true);
          expect(LiveGameViewSchema.safeParse(view).success).toBe(false);
          if (view.status === 'lost') lost++;
          if (view.explodedMine !== undefined) withExploded++;
          break;
        }
        expect(LiveGameViewSchema.safeParse(view).success).toBe(true);
      }
    }
    // Guard: the sample reaches the cases it is meant to check.
    expect(finished).toBeGreaterThan(50);
    expect(lost).toBeGreaterThan(40);
    expect(withExploded).toBe(lost);
  });
});
