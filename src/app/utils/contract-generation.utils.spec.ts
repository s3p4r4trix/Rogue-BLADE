import { describe, expect, it } from 'vitest';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import {
  MISSION_TIERS,
  RESISTANCE_PROFILES,
  contractBoardTiers,
  contractDurationSeconds,
  contractEnemyTypeId,
  currentTierForThreat,
  strikesToNextTier
} from './contract-generation.utils';

describe('contract generation rules (shared by MissionStore and the battle simulator)', () => {
  /**
   * WHY: The simulator takes its enemy mix from these rules. Phalanx must stay out of Tier I and II
   * (core_mechanics.md Section 6.0), and armored profiles are half of all draws.
   */
  it('maps profiles to enemies per tier and keeps Phalanx at Tier III and above', () => {
    const enemiesForTier = (index: number) =>
      RESISTANCE_PROFILES.map((profile) => contractEnemyTypeId(MISSION_TIERS[index], profile.type));
    expect(enemiesForTier(0)).toEqual(['GUARDIAN_UNIT', 'EMP_WARDEN', 'SCYTHE_DRONE', 'GUARDIAN_UNIT']);
    expect(enemiesForTier(1)).toEqual(['GUARDIAN_UNIT', 'EMP_WARDEN', 'SCYTHE_DRONE', 'GUARDIAN_UNIT']);
    expect(enemiesForTier(2)).toEqual(['PHALANX_TANK', 'EMP_WARDEN', 'SCYTHE_DRONE', 'PHALANX_TANK']);
    expect(enemiesForTier(3)).toEqual(['PHALANX_TANK', 'EMP_WARDEN', 'SCYTHE_DRONE', 'PHALANX_TANK']);
  });

  /** WHY: Overdrive starts at the contract length, which is fixed per tier and no longer grows with run history (Section 6.6). */
  it('uses fixed contract lengths of 60 / 90 / 120 / 120 s', () => {
    expect(MISSION_TIERS.map((tier) => contractDurationSeconds(tier))).toEqual([60, 90, 120, 120]);
  });

  /** WHY: The Threat Bar is the only thing that moves the board; the step is the tunable `STRIKES_PER_TIER` (Section 6.0). */
  it('steps the current tier every STRIKES_PER_TIER settled strikes and caps at Tier IV', () => {
    const step = ECONOMY_CONFIG.STRIKES_PER_TIER;
    expect(step).toBe(10);
    expect(currentTierForThreat(0)).toBe('Tier I (Low)');
    expect(currentTierForThreat(step - 1)).toBe('Tier I (Low)');
    expect(currentTierForThreat(step)).toBe('Tier II (Moderate)');
    expect(currentTierForThreat(2 * step)).toBe('Tier III (High)');
    expect(currentTierForThreat(3 * step)).toBe('Tier IV (Extreme)');
    expect(currentTierForThreat(1000)).toBe('Tier IV (Extreme)');
  });

  /** WHY: damaged or negative counters must fall back to a fresh run instead of breaking the board. */
  it('treats a negative or non-finite threat as a fresh run', () => {
    expect(currentTierForThreat(-5)).toBe('Tier I (Low)');
    expect(currentTierForThreat(Number.NaN)).toBe('Tier I (Low)');
    expect(strikesToNextTier(Number.NaN)).toBe(ECONOMY_CONFIG.STRIKES_PER_TIER);
  });

  /** WHY: a fresh run must see only Tier I, and Tier I must leave the board only two tiers up (Section 6.0). */
  it('slides a window of the lower and current tier across the three board slots', () => {
    expect(contractBoardTiers(0)).toEqual(['Tier I (Low)', 'Tier I (Low)', 'Tier I (Low)']);
    expect(contractBoardTiers(9)).toEqual(['Tier I (Low)', 'Tier I (Low)', 'Tier I (Low)']);
    expect(contractBoardTiers(10)).toEqual(['Tier I (Low)', 'Tier II (Moderate)', 'Tier II (Moderate)']);
    expect(contractBoardTiers(19)).toEqual(['Tier I (Low)', 'Tier II (Moderate)', 'Tier II (Moderate)']);
    expect(contractBoardTiers(20)).toEqual(['Tier II (Moderate)', 'Tier III (High)', 'Tier III (High)']);
    expect(contractBoardTiers(30)).toEqual(['Tier III (High)', 'Tier IV (Extreme)', 'Tier IV (Extreme)']);
    expect(contractBoardTiers(99)).toEqual(['Tier III (High)', 'Tier IV (Extreme)', 'Tier IV (Extreme)']);
  });

  /** WHY: the meter on the Missions screen counts down to the next tier and reads full at Tier IV. */
  it('counts the strikes left until the next tier', () => {
    expect(strikesToNextTier(0)).toBe(10);
    expect(strikesToNextTier(9)).toBe(1);
    expect(strikesToNextTier(10)).toBe(10);
    expect(strikesToNextTier(29)).toBe(1);
    expect(strikesToNextTier(30)).toBeNull();
  });
});
