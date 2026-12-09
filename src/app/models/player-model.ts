/**
 * Player currency balances, split into two tiers (core_mechanics.md Section 6.7).
 * Run-bound `credits` and `scrap` are zeroed by a total squad wipe;
 * permanent `polymer` and `zenithData` survive it.
 */
export interface PlayerResources {
  credits: number;
  polymer: number;
  scrap: number;
  zenithData: number;
}

/** A price or reward touching any subset of currencies; omitted currencies count as zero. */
export type ResourceCost = Partial<PlayerResources>;

export interface PlayerProfile {
  username: string;
  email: string;
}

export interface PlayerStats {
  totalPlayTime: number;
  successfulRuns: number;
  failedRuns: number;
}

export interface AudioSettings {
  muted: boolean;
  volume: number;
}
