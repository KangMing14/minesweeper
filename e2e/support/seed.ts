// M3-T08. The seed that the smoke tests make the client draw. Any seed that gives a board which is not won at
// creation and needs several clicks would do; `winningPlan.spec.ts` checks that this one is such a seed.
export const SMOKE_SEED = 4242;

/**
 * M5-T08. The seed of every match on the test server (`support/raceServer.ts`). One seed for all matches and
 * all difficulties: `racePlans.spec.ts` checks that it gives a board that is not won at creation and needs
 * several clicks on the beginner and the expert board.
 */
export const RACE_SEED = SMOKE_SEED;
