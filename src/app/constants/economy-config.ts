import { MissionDifficulty } from '../models/mission-model';
import { ResourceCost } from '../models/player-model';

/** Mean payout of one won strike at a tier (each win varies around it by LOOT_VARIANCE) (core_mechanics.md Section 6.8.2). */
export interface TierLoot {
  readonly credits: number;
  readonly scrap: number;
  readonly polymer: number;
}

/**
 * Two-tier economy tunables (core_mechanics.md Section 6.7).
 * WHY a dedicated file: these numbers drive the meta-progression pace and are balanced
 * against mission loot, not against combat physics, so they live apart from COMBAT_CONFIG.
 */
export const ECONOMY_CONFIG = {
  /**
   * Settled strikes per Threat Bar tier step (Section 6.0). With `10` a fresh starter drone has time to
   * afford a Tier II build before Tier I leaves the board; `3` to `8` locked it out in the run model.
   */
  STRIKES_PER_TIER: 10,
  /** Zenith Data awarded per hostile killed by any deployed drone (Sections 6.7.1, 6.8.5). */
  ZENITH_DATA_PER_KILL: 1,
  /** Zenith Data awarded per cleared wave, win or loss (Sections 6.7.1, 6.8.5). */
  ZENITH_DATA_PER_WAVE: 2,
  /**
   * Scrap price to restore one hull HP (Section 6.8.3). A flat per-HP price is fair across hulls
   * because enemies deal absolute damage, not a share of hull.
   */
  REPAIR_SCRAP_PER_HP: 0.5,
  /**
   * Run-bound price of one part copy per Zenith Data of its research blueprint (Section 6.8.4).
   * Pricing off the blueprint keeps every part ranked the way research already ranks it, with no
   * second price table to maintain. Doubled (was 4 / 2) when research prices were halved
   * (Section 6.8.5), so part prices stay where the Threat Bar's `STRIKES_PER_TIER` was chosen
   * against them; odd blueprint costs shift a part price by at most 4 Credits and 2 Scrap.
   */
  FABRICATION_CREDITS_PER_ZD: 8,
  FABRICATION_SCRAP_PER_ZD: 4,
  /**
   * Mean loot per won strike (Section 6.8.2); each win rolls around it by LOOT_VARIANCE. It never reads squad power or run history, so
   * better gear pays off in survival, not income. Tier IV loot is still a placeholder: the Tier IV reference (core_mechanics.md Section 6.3) loses about 75% hull per fight, so repair eats most of the Scrap.
   */
  WIN_LOOT_BY_TIER: {
    'Tier I (Low)': { credits: 60, scrap: 40, polymer: 12 },
    'Tier II (Moderate)': { credits: 150, scrap: 100, polymer: 30 },
    'Tier III (High)': { credits: 320, scrap: 220, polymer: 60 },
    'Tier IV (Extreme)': { credits: 600, scrap: 400, polymer: 110 }
  } as Readonly<Record<MissionDifficulty, TierLoot>>,
  /**
   * Per-win payout variance (Section 6.8.2): each currency pays its table value times a uniform
   * factor in [1 - v, 1 + v], so the table stays the mean while no two wins pay the same.
   */
  LOOT_VARIANCE: 0.2,
  /** Most parts a wipe lets the player keep in total, one per drone at most (Section 6.7.3 step 7). */
  WIPE_SALVAGE_MAX_PARTS: 3,
  /** Defeat salvage shape (Section 6.8.2): a share of the win payout, never below a floor. */
  DEFEAT_SALVAGE: {
    CREDITS_SHARE: 0.15,
    CREDITS_FLOOR: 10,
    SCRAP_SHARE: 0.25,
    SCRAP_FLOOR: 15
  } as const,
  /**
   * Run-bound price to fabricate the drone for an unlocked Bay 2–5 (Section 6.7.4).
   * Scrap is always half the Credits price.
   */
  DRONE_FABRICATION_COSTS: {
    // Polymer is 25% of the bay's research Polymer price (Section 6.7.4): the one permanent
    // currency in a run-bound price, so losing a drone also slows research.
    2: { credits: 200, scrap: 100, polymer: 25 },
    3: { credits: 500, scrap: 250, polymer: 55 },
    4: { credits: 1000, scrap: 500, polymer: 105 },
    5: { credits: 2000, scrap: 1000, polymer: 188 }
  } as Readonly<Record<number, Readonly<ResourceCost>>>
} as const;
