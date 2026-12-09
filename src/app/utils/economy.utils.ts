import { ECONOMY_CONFIG } from '../constants/economy-config';
import { PlayerResources, ResourceCost } from '../models/player-model';

/** Display order shared by cost readouts, so every price lists currencies the same way. */
export const RESOURCE_KEYS: readonly (keyof PlayerResources)[] = [
  'credits',
  'scrap',
  'polymer',
  'zenithData'
];

/** Player-facing currency names. */
export const RESOURCE_LABELS: Readonly<Record<keyof PlayerResources, string>> = {
  credits: 'Credits',
  scrap: 'Scrap',
  polymer: 'Polymer',
  zenithData: 'Zenith Data'
};

export const EMPTY_RESOURCES: Readonly<PlayerResources> = {
  credits: 0,
  polymer: 0,
  scrap: 0,
  zenithData: 0
};

/**
 * True when every currency in `cost` is covered by `resources`.
 * WHY one helper: Genesis, the Hub, research, and fabrication all gate on affordability,
 * and a currency added to one copy but not the others would show a button the service refuses.
 */
export function canAffordCost(resources: PlayerResources, cost: ResourceCost): boolean {
  return RESOURCE_KEYS.every((key) => resources[key] >= (cost[key] ?? 0));
}

/** Flips a price into a deduction for `PlayerStore.addResources`. */
export function negateCost(cost: ResourceCost): ResourceCost {
  const negated: ResourceCost = {};
  for (const key of RESOURCE_KEYS) {
    if (cost[key]) negated[key] = -(cost[key] as number);
  }
  return negated;
}

/**
 * Zenith Data earned from one settled strike (core_mechanics.md Section 6.7.1).
 * Negative or non-finite inputs count as zero so corrupt telemetry can never drain the balance.
 */
export function computeZenithDataReward(squadKills: number, wavesCleared: number): number {
  const kills = Number.isFinite(squadKills) ? Math.max(0, Math.floor(squadKills)) : 0;
  const waves = Number.isFinite(wavesCleared) ? Math.max(0, Math.floor(wavesCleared)) : 0;
  return kills * ECONOMY_CONFIG.ZENITH_DATA_PER_KILL + waves * ECONOMY_CONFIG.ZENITH_DATA_PER_WAVE;
}

/**
 * Total squad wipe test (core_mechanics.md Section 6.7.2): a lost strike where every deployed
 * drone ended destroyed. A retreat or any surviving WITHDRAWN drone keeps the run alive.
 */
export function isTotalSquadWipe(success: boolean, deployedDroneHulls: readonly number[]): boolean {
  return !success && deployedDroneHulls.length > 0 && deployedDroneHulls.every((hp) => hp <= 0);
}

/** Run-bound fabrication price for Bay 2–5, or null for Bay 1 and out-of-range bays. */
export function getDroneFabricationCost(bayNumber: number): ResourceCost | null {
  return ECONOMY_CONFIG.DRONE_FABRICATION_COSTS[bayNumber] ?? null;
}

/**
 * Coerces persisted resources into a complete, non-negative balance.
 * WHY: pre-m3 saves have no `zenithData`, and hand-edited or corrupt saves can hold strings or NaN.
 */
export function sanitizeResources(raw: unknown): PlayerResources {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const sanitized = { ...EMPTY_RESOURCES };
  for (const key of RESOURCE_KEYS) {
    const value = source[key];
    sanitized[key] = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  }
  return sanitized;
}
