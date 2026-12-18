import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity } from '../models/combat-model';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { MissionContract } from '../models/mission-model';
import { WaveManagerService } from './wave-manager.service';

function createMission(overrides: Partial<MissionContract> = {}): MissionContract {
  return {
    id: 'm-wave-test',
    targetName: 'Test Sector',
    description: 'Wave test mission',
    difficulty: 'Tier I (Low)',
    durationSeconds: 120,
    expectedResistance: 'Balanced Defense',
    enemyTypeId: 'SCYTHE_DRONE',
    ...overrides
  };
}

describe('WaveManagerService', () => {
  let service: WaveManagerService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(WaveManagerService);
  });

  /**
   * WHY: core_mechanics.md Sec 6.4 defines 1 wave for Tier I, 2 for Tier II, and 3 for Tiers III–IV.
   */
  it('should return expected wave counts for Tiers I through IV', () => {
    expect(service.getWaveCountForTier('Tier I (Low)')).toBe(1);
    expect(service.getWaveCountForTier('Tier II (Moderate)')).toBe(2);
    expect(service.getWaveCountForTier('Tier III (High)')).toBe(3);
    expect(service.getWaveCountForTier('Tier IV (Extreme)')).toBe(3);
  });

  /**
   * WHY: Tier I always has 1 hostile (the veteran SCYTHE_DRONE escort is deleted, core_mechanics.md Sec 6.0);
   * Tiers II–IV build mixed multi-wave Zenith compositions matching core_mechanics.md Sec 6.4.
   */
  it('should build tiered wave compositions across Tiers I–IV', () => {
    const tier1 = createMission({ difficulty: 'Tier I (Low)', enemyTypeId: 'GUARDIAN_UNIT' });
    expect(service.buildWavePlan(tier1)).toEqual([['GUARDIAN_UNIT']]);

    const tier2Guardian = createMission({ difficulty: 'Tier II (Moderate)', enemyTypeId: 'GUARDIAN_UNIT' });
    expect(service.buildWavePlan(tier2Guardian)).toEqual([
      ['GUARDIAN_UNIT', 'SCYTHE_DRONE'],
      ['GUARDIAN_UNIT', 'EMP_WARDEN']
    ]);

    const tier2Scythe = createMission({ difficulty: 'Tier II (Moderate)', enemyTypeId: 'SCYTHE_DRONE' });
    expect(service.buildWavePlan(tier2Scythe)).toEqual([
      ['SCYTHE_DRONE', 'SCYTHE_DRONE'],
      ['SCYTHE_DRONE', 'GUARDIAN_UNIT']
    ]);

    const tier3 = createMission({ difficulty: 'Tier III (High)', enemyTypeId: 'SCYTHE_DRONE' });
    expect(service.buildWavePlan(tier3)).toEqual([
      ['SCYTHE_DRONE', 'SCYTHE_DRONE'],
      ['SCYTHE_DRONE', 'GUARDIAN_UNIT', 'SCYTHE_DRONE'],
      ['SCYTHE_DRONE', 'PHALANX_TANK', 'EMP_WARDEN']
    ]);

    const tier4 = createMission({ difficulty: 'Tier IV (Extreme)', enemyTypeId: 'EMP_WARDEN' });
    expect(service.buildWavePlan(tier4)).toEqual([
      ['EMP_WARDEN', 'GUARDIAN_UNIT', 'SCYTHE_DRONE'],
      ['EMP_WARDEN', 'PHALANX_TANK', 'EMP_WARDEN'],
      ['PHALANX_TANK', 'EMP_WARDEN', 'EMP_WARDEN']
    ]);
  });

  /**
   * WHY: spawnWaveEntities must place hostiles along far-edge y=90 slots, disambiguate
   * duplicate templates with #1/#2 suffixes, and scale HP/shields by tier and runScale.
   */
  it('should spawn far-edge slots, number duplicate templates, and apply tier scaling', () => {
    const tier2 = createMission({ difficulty: 'Tier II (Moderate)', enemyTypeId: 'SCYTHE_DRONE' });
    const twoDupes = service.spawnWaveEntities(tier2, ['SCYTHE_DRONE', 'SCYTHE_DRONE']);

    expect(twoDupes).toHaveLength(2);
    expect(twoDupes[0].position).toEqual({ x: 310, y: 90 });
    expect(twoDupes[1].position).toEqual({ x: 490, y: 90 });
    expect(twoDupes[0].name).toMatch(/#1$/);
    expect(twoDupes[1].name).toMatch(/#2$/);

    // Tier II hpMult=1.4, and no run scaling (core_mechanics.md Section 6.0)
    const baseHp = ENEMY_TEMPLATES['SCYTHE_DRONE'].stats.maxHp;
    expect(twoDupes[0].stats.maxHp).toBe(Math.floor(baseHp * 1.4));

    const threeMixed = service.spawnWaveEntities(
      createMission({ difficulty: 'Tier III (High)' }),
      ['SCYTHE_DRONE', 'PHALANX_TANK', 'EMP_WARDEN']
    );
    expect(threeMixed.map((e) => e.position.y)).toEqual([90, 90, 90]);
    expect(threeMixed[0].position.x).toBe(160);
    expect(threeMixed[1].position.x).toBe(400);
    expect(threeMixed[2].position.x).toBe(640);
    expect(threeMixed[1].name).not.toMatch(/#\d+$/);
  });

  describe('Carrier bay (core_mechanics 6.10.1)', () => {
    const cfg = COMBAT_CONFIG.ARCHETYPE_AI.CARRIER;
    const mission = createMission({ difficulty: 'Tier II (Moderate)' });

    /** Steps the bay in 0.1 s ticks so fractional timers are exercised, not one big jump. */
    function runBay(entities: CombatEntity[], seconds: number) {
      let current = entities;
      const allLaunched: CombatEntity[] = [];
      const ticks = Math.round(seconds * 10);
      for (let tick = 0; tick < ticks; tick++) {
        const result = service.advanceCarrierBays(mission, current, 0.1);
        current = [...result.entities, ...result.launched];
        allLaunched.push(...result.launched);
      }
      return { current, allLaunched };
    }

    function spawnCarrier(): CombatEntity {
      return service.spawnWaveEntities(mission, ['CARRIER'])[0];
    }

    /**
     * WHY: the Carrier's whole identity is the timed add stream; the first launch must wait for the
     * first-launch delay so players see the Carrier before its adds.
     */
    it('launches nothing before the first-launch delay and one add right after', () => {
      const early = runBay([spawnCarrier()], cfg.firstLaunchDelaySeconds - 0.5);
      expect(early.allLaunched).toHaveLength(0);
      const later = runBay([spawnCarrier()], cfg.firstLaunchDelaySeconds + 0.5);
      expect(later.allLaunched).toHaveLength(1);
      expect(later.allLaunched[0].archetype).toBe('SCYTHE_DRONE');
      expect(later.allLaunched[0].carrierParentId).toBe(later.current[0].id);
    });

    /**
     * WHY: an uncapped spawner can stop a fight settling and crowd a phone screen (6.10.1 owner cap).
     * With nothing killing adds, alive adds must never exceed the alive cap.
     */
    it('never keeps more than the alive cap of adds', () => {
      const { current } = runBay([spawnCarrier()], 60);
      const adds = current.filter((entity) => entity.carrierParentId);
      expect(adds).toHaveLength(cfg.maxAddsAlive);
    });

    /**
     * WHY: the per-fight cap bounds total adds even when the player keeps killing them.
     */
    it('stops launching after the per-fight cap even when adds die', () => {
      let current: CombatEntity[] = [spawnCarrier()];
      let launched = 0;
      for (let tick = 0; tick < 3000; tick++) {
        const result = service.advanceCarrierBays(mission, current, 0.1);
        launched += result.launched.length;
        // Kill every add immediately so only the per-fight cap can stop the stream.
        current = result.entities;
      }
      expect(launched).toBe(cfg.maxAddsPerFight);
    });

    /**
     * WHY: a dead Carrier launches nothing more and its living adds stay (6.10.1 intended answer).
     */
    it('launches nothing from a dead Carrier', () => {
      const carrier = spawnCarrier();
      const dead = { ...carrier, stats: { ...carrier.stats, hp: 0 } };
      const result = service.advanceCarrierBays(mission, [dead], 100);
      expect(result.launched).toHaveLength(0);
    });

    /**
     * WHY: interrogate found an add spawned at y = -3.5 beside a wall; adds must start inside the arena.
     */
    it('launches adds inside the arena when the Carrier hugs a wall', () => {
      const carrier = { ...spawnCarrier(), position: { x: 5, y: 5 } };
      const { allLaunched } = runBay([carrier], 8);
      expect(allLaunched.length).toBeGreaterThan(0);
      for (const add of allLaunched) {
        expect(add.position.x).toBeGreaterThanOrEqual(0);
        expect(add.position.y).toBeGreaterThanOrEqual(0);
      }
    });

    /**
     * WHY: edge case, no Carrier in the field must be a pure pass-through.
     */
    it('passes entities through when no Carrier is present', () => {
      const [scythe] = service.spawnWaveEntities(mission, ['SCYTHE_DRONE']);
      const result = service.advanceCarrierBays(mission, [scythe], 5);
      expect(result.entities).toEqual([scythe]);
      expect(result.launched).toHaveLength(0);
    });
  });
});
