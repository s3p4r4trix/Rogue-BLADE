import { Injectable } from '@angular/core';
import { createSeededRandom } from '../utils/arena-layout.utils';
import { setCombatIdSeed } from '../utils/combat-id.utils';

/**
 * Single source of randomness for the combat simulation (crit rolls, evasion rolls, swarm
 * reliability rolls, base-AI jitter).
 *
 * WHY: Combat drew from `Math.random` directly, so the same build and seed could never replay
 * the same strike, and loadout comparisons carried crit/evasion noise. One injectable source lets
 * the simulator and replay tests seed a fight while live play keeps today's unseeded behavior.
 * Without a seed it defers to `Math.random` at call time, so specs that stub `Math.random` still work.
 */
@Injectable({ providedIn: 'root' })
export class CombatRandomService {
  private seededSource: (() => number) | null = null;

  /**
   * Switches to a deterministic stream (mulberry32). Call at encounter start: the same seed,
   * build, and tick order then yield the same outcome. Pass `null` to return to unseeded play.
   */
  public seed(seed: number | null): void {
    this.seededSource = seed === null ? null : createSeededRandom(seed);
    setCombatIdSeed(seed);
  }

  /** Next uniform value in `[0, 1)`. Draw order is part of the replay contract: do not add or reorder draws casually. */
  public next(): number {
    return this.seededSource ? this.seededSource() : Math.random();
  }
}
