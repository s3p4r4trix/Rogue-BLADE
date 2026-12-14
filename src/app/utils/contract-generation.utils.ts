import { ArmorType } from '../models/hardware-model';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import { MissionDifficulty } from '../models/mission-model';

/** Fixed contract length per tier in seconds (Section 6.6). */
const CONTRACT_DURATION_SECONDS: Record<MissionDifficulty, number> = {
  'Tier I (Low)': 60,
  'Tier II (Moderate)': 90,
  'Tier III (High)': 120,
  'Tier IV (Extreme)': 120
};

/** Index into `MISSION_TIERS` of the first tier that may field a Phalanx as the primary enemy (Tier III). */
const PHALANX_MIN_TIER_INDEX = 2;

/**
 * Pure contract-generation rules shared by `MissionStore` and the headless battle simulator.
 *
 * WHY a separate module: the simulator must fight the same enemy mix and contract length the
 * contract board offers. Keeping the rules here means the board and the simulator cannot drift.
 */

/** A resistance profile on the contract board. Each profile is drawn with equal chance. */
export interface ResistanceProfile {
  label: string;
  type: ArmorType;
}

/** Board resistance profiles. `HEAVY_ARMOR` appears twice, so armored contracts are 2 of 4 draws. */
export const RESISTANCE_PROFILES: readonly ResistanceProfile[] = [
  { label: 'Heavy Armor (Mech Resistance)', type: 'HEAVY_ARMOR' },
  { label: 'Energy Shields (Zenith Tech)', type: 'ENERGY_SHIELD' },
  { label: 'Unarmored Swarm (Flesh)', type: 'UNARMORED' },
  { label: 'Balanced Defense', type: 'HEAVY_ARMOR' }
];

/** All tiers in ascending order; the Threat Bar (core_mechanics.md Section 6.0) climbs through them. */
export const MISSION_TIERS: readonly MissionDifficulty[] = [
  'Tier I (Low)',
  'Tier II (Moderate)',
  'Tier III (High)',
  'Tier IV (Extreme)'
];

/** Contracts on the board at once; slot 0 is the lower window tier, slots 1 and 2 the current tier. */
export const CONTRACT_BOARD_SLOTS = 3;

/**
 * Current tier for a threat level (core_mechanics.md Section 6.0): one tier per `STRIKES_PER_TIER`
 * settled strikes, capped at Tier IV.
 * WHY: threat is the only thing that moves the board, so a wiped player always starts back on Tier I.
 */
export function currentTierForThreat(threatLevel: number): MissionDifficulty {
  const safeThreat = Number.isFinite(threatLevel) ? Math.max(0, Math.floor(threatLevel)) : 0;
  const tierIndex = Math.min(MISSION_TIERS.length - 1, Math.floor(safeThreat / ECONOMY_CONFIG.STRIKES_PER_TIER));
  return MISSION_TIERS[tierIndex];
}

/**
 * Tier of each board slot for a threat level: the sliding window is the current tier plus the one
 * below it (all Tier I while threat is under one tier step).
 * WHY a lower slot: Tier I leaves the board only once the player is two tiers up, so a build that
 * is not ready for the new tier still has somewhere to earn.
 */
export function contractBoardTiers(threatLevel: number): MissionDifficulty[] {
  const currentIndex = MISSION_TIERS.indexOf(currentTierForThreat(threatLevel));
  const lowerTier = MISSION_TIERS[Math.max(0, currentIndex - 1)];
  const currentTier = MISSION_TIERS[currentIndex];
  return [lowerTier, currentTier, currentTier];
}

/** Ticks left until the board moves up a tier, or `null` at Tier IV where the bar is full. */
export function strikesToNextTier(threatLevel: number): number | null {
  const safeThreat = Number.isFinite(threatLevel) ? Math.max(0, Math.floor(threatLevel)) : 0;
  if (MISSION_TIERS.indexOf(currentTierForThreat(safeThreat)) >= MISSION_TIERS.length - 1) return null;
  return ECONOMY_CONFIG.STRIKES_PER_TIER - (safeThreat % ECONOMY_CONFIG.STRIKES_PER_TIER);
}

/**
 * Contract length in seconds for a tier (core_mechanics.md Sections 6.0 and 6.6). Fixed: it no
 * longer grows with run history. Tier IV reuses 120, not yet retuned (core_mechanics.md Section 6.0).
 * WHY: Overdrive starts at this time, so the simulator must use the same value.
 */
export function contractDurationSeconds(difficulty: MissionDifficulty): number {
  return CONTRACT_DURATION_SECONDS[difficulty];
}

/**
 * Primary enemy template for a tier and resistance profile.
 * WHY: `PHALANX_TANK` stays out of Tier I and II; only Tier III and above map heavy armor to it.
 */
export function contractEnemyTypeId(difficulty: MissionDifficulty, resistanceType: ArmorType): string {
  if (resistanceType === 'UNARMORED') return 'SCYTHE_DRONE';
  if (resistanceType === 'ENERGY_SHIELD') return 'EMP_WARDEN';
  if (MISSION_TIERS.indexOf(difficulty) >= PHALANX_MIN_TIER_INDEX && resistanceType === 'HEAVY_ARMOR') return 'PHALANX_TANK';
  return 'GUARDIAN_UNIT';
}
