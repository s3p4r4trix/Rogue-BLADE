import { describe, expect, it } from 'vitest';
import { RESISTANCE_PROFILES, contractDurationSeconds, contractEnemyTypeId } from './contract-generation.utils';

describe('contract generation rules (shared by MissionStore and the battle simulator)', () => {
  /**
   * WHY: The simulator takes its enemy mix from these rules. Phalanx must stay out of Tier I and II
   * (docs/roadmap.md, Threat Bar item), and armored profiles are half of all draws.
   */
  it('maps profiles to enemies per board slot and keeps Phalanx at Tier III', () => {
    const enemiesForSlot = (slot: number) => RESISTANCE_PROFILES.map((profile) => contractEnemyTypeId(slot, profile.type));
    expect(enemiesForSlot(0)).toEqual(['GUARDIAN_UNIT', 'EMP_WARDEN', 'SCYTHE_DRONE', 'GUARDIAN_UNIT']);
    expect(enemiesForSlot(1)).toEqual(['GUARDIAN_UNIT', 'EMP_WARDEN', 'SCYTHE_DRONE', 'GUARDIAN_UNIT']);
    expect(enemiesForSlot(2)).toEqual(['PHALANX_TANK', 'EMP_WARDEN', 'SCYTHE_DRONE', 'PHALANX_TANK']);
  });

  /** WHY: Overdrive starts at the contract length, so fresh-run lengths and their caps must match core_mechanics.md Section 6.6. */
  it('uses 60 / 90 / 120 s on a fresh run and caps run growth', () => {
    expect([0, 1, 2].map((slot) => contractDurationSeconds(slot, 0))).toEqual([60, 90, 120]);
    expect([0, 1, 2].map((slot) => contractDurationSeconds(slot, 1000))).toEqual([120, 180, 300]);
  });
});
