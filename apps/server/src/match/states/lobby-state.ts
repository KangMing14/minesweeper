import { MatchError } from '../errors.js';
import { MAX_PLAYERS } from '../roster.js';
import type { MatchPlayer } from '../types.js';
import { CountdownState } from './countdown-state.js';
import type { MatchContext } from './match-state.js';
import { BaseState } from './match-state.js';

/**
 * Waiting for two players to join and ready up. Both ready starts the countdown. The one state in which a
 * player may join.
 */
export class LobbyState extends BaseState {
  readonly name = 'lobby' as const;

  /** Makes the lobby state for a match. */
  constructor(ctx: MatchContext) {
    super(ctx);
  }

  override join(player: MatchPlayer): void {
    const { roster } = this.ctx;
    if (roster.has(player.id)) {
      throw new MatchError('already-joined', `match ${this.ctx.code}: player is already in`);
    }
    if (roster.size >= MAX_PLAYERS) {
      throw new MatchError('match-full', `match ${this.ctx.code}: no room for another player`);
    }
    roster.add(player.id);
    this.ctx.emit({ type: 'lobby' });
  }

  override ready(playerId: string): void {
    const { roster } = this.ctx;
    if (!roster.has(playerId)) {
      throw new MatchError('unknown-player', `match ${this.ctx.code}: player is not in the match`);
    }
    // A second "ready" changes nothing, so a client that resends it is harmless and nobody is told twice.
    if (roster.isReady(playerId)) return;
    roster.markReady(playerId);
    this.ctx.emit({ type: 'lobby' });
    if (roster.allReady()) this.ctx.transition(new CountdownState(this.ctx));
  }
}
