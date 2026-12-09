import { ResourceCost } from '../models/player-model';

/**
 * Two-tier economy tunables (core_mechanics.md Section 6.7).
 * WHY a dedicated file: these numbers drive the meta-progression pace and are balanced
 * against mission loot, not against combat physics, so they live apart from COMBAT_CONFIG.
 */
export const ECONOMY_CONFIG = {
  /** Zenith Data awarded per hostile killed by any deployed drone (Section 6.7.1). */
  ZENITH_DATA_PER_KILL: 2,
  /** Zenith Data awarded per cleared wave, win or loss (Section 6.7.1). */
  ZENITH_DATA_PER_WAVE: 5,
  /**
   * Run-bound price to fabricate the drone for an unlocked Bay 2–5 (Section 6.7.4).
   * Scrap is always half the Credits price.
   */
  DRONE_FABRICATION_COSTS: {
    2: { credits: 200, scrap: 100 },
    3: { credits: 500, scrap: 250 },
    4: { credits: 1000, scrap: 500 },
    5: { credits: 2000, scrap: 1000 }
  } as Readonly<Record<number, Readonly<ResourceCost>>>
} as const;
