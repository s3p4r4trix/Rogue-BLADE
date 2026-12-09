import { ArmorType } from '../models/hardware-model';
import { MissionDifficulty } from '../models/mission-model';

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

/** Board slot to tier: slot 0 is Tier I, slot 1 Tier II, slot 2 Tier III. */
export const CONTRACT_BOARD_TIERS: readonly MissionDifficulty[] = ['Tier I (Low)', 'Tier II (Moderate)', 'Tier III (High)'];

/**
 * Contract length in seconds for a board slot (core_mechanics.md Section 6.6).
 * WHY: Overdrive starts at this time (Section 6.6), so the simulator must use the same value.
 */
export function contractDurationSeconds(boardIndex: number, successfulRuns: number): number {
  if (boardIndex === 0) return Math.min(120, 60 + successfulRuns * 5);
  if (boardIndex === 1) return Math.min(180, 90 + successfulRuns * 10);
  return Math.min(300, 120 + successfulRuns * 15);
}

/**
 * Primary enemy template for a board slot and resistance profile.
 * WHY: `PHALANX_TANK` stays out of Tier I and II; only the Tier III slot maps armor to it.
 */
export function contractEnemyTypeId(boardIndex: number, resistanceType: ArmorType): string {
  if (resistanceType === 'UNARMORED') return 'SCYTHE_DRONE';
  if (resistanceType === 'ENERGY_SHIELD') return 'EMP_WARDEN';
  if (boardIndex === 2 && resistanceType === 'HEAVY_ARMOR') return 'PHALANX_TANK';
  return 'GUARDIAN_UNIT';
}
