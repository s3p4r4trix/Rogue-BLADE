import { ECONOMY_CONFIG, TierLoot } from '../constants/economy-config';
import { MissionDifficulty } from '../models/mission-model';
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

/** Compact price text for tight UI, e.g. `48 CR / 24 Scrap`; omits currencies the price does not use. */
export function formatCostShort(cost: ResourceCost): string {
  const parts: string[] = [];
  if (cost.credits) parts.push(`${cost.credits} CR`);
  if (cost.scrap) parts.push(`${cost.scrap} Scrap`);
  if (cost.polymer) parts.push(`${cost.polymer} PLY`);
  if (cost.zenithData) parts.push(`${cost.zenithData} ZD`);
  return parts.join(' / ');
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

/** Fixed win payout for a contract tier (core_mechanics.md Section 6.8.2); unknown tiers fall back to Tier I. */
export function getWinLoot(difficulty: MissionDifficulty): TierLoot {
  return ECONOMY_CONFIG.WIN_LOOT_BY_TIER[difficulty] ?? ECONOMY_CONFIG.WIN_LOOT_BY_TIER['Tier I (Low)'];
}

/**
 * Rolls one win's payout (Section 6.8.2): every currency independently pays its table value times a
 * uniform factor in `[1 - LOOT_VARIANCE, 1 + LOOT_VARIANCE]`, rounded to nearest so the mean stays the table.
 * `random` is injectable so tests can pin the roll.
 */
export function rollWinLoot(difficulty: MissionDifficulty, random: () => number = Math.random): TierLoot {
  const base = getWinLoot(difficulty);
  const variance = ECONOMY_CONFIG.LOOT_VARIANCE;
  const roll = (tableValue: number): number => Math.round(tableValue * (1 + variance * (2 * random() - 1)));
  return { credits: roll(base.credits), scrap: roll(base.scrap), polymer: roll(base.polymer) };
}

/** Lowest and highest payout `rollWinLoot` can give per currency, for the contract card. */
export function getWinLootRange(difficulty: MissionDifficulty): { min: TierLoot; max: TierLoot } {
  const base = getWinLoot(difficulty);
  const variance = ECONOMY_CONFIG.LOOT_VARIANCE;
  const bound = (factor: number): TierLoot => ({
    credits: Math.round(base.credits * factor),
    scrap: Math.round(base.scrap * factor),
    polymer: Math.round(base.polymer * factor)
  });
  return { min: bound(1 - variance), max: bound(1 + variance) };
}

/**
 * Defeat salvage for a lost strike (Section 6.8.2): a share of the tier's win payout, floored,
 * then scaled by cleared waves. Polymer is never salvaged.
 */
export function computeDefeatSalvage(
  difficulty: MissionDifficulty,
  defeatWaveMult: number
): { credits: number; scrap: number } {
  const win = getWinLoot(difficulty);
  const salvage = ECONOMY_CONFIG.DEFEAT_SALVAGE;
  return {
    credits: Math.floor(Math.max(salvage.CREDITS_FLOOR, Math.floor(salvage.CREDITS_SHARE * win.credits)) * defeatWaveMult),
    scrap: Math.floor(Math.max(salvage.SCRAP_FLOOR, Math.floor(salvage.SCRAP_SHARE * win.scrap)) * defeatWaveMult)
  };
}

/**
 * Scrap price to restore `hpToRestore` hull HP (Section 6.8.3). Rounds up so a fractional
 * deficit still costs at least one Scrap; non-finite or non-positive input costs nothing.
 */
export function computeRepairScrapCost(hpToRestore: number): number {
  if (!Number.isFinite(hpToRestore) || hpToRestore <= 0) return 0;
  return Math.ceil(hpToRestore * ECONOMY_CONFIG.REPAIR_SCRAP_PER_HP);
}
