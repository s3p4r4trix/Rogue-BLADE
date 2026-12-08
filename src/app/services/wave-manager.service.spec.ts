import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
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
    potentialLoot: { polymerMin: 40, polymerMax: 40, scrapMin: 60, scrapMax: 60, creditsBonus: 100 },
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
   * WHY: Tier I starts with 1 hostile on run 0 and adds a SCYTHE_DRONE escort from run 1+;
   * Tiers II–IV build mixed multi-wave Zenith compositions matching core_mechanics.md Sec 6.4.
   */
  it('should build tiered wave compositions across Tiers I–IV', () => {
    const tier1 = createMission({ difficulty: 'Tier I (Low)', enemyTypeId: 'GUARDIAN_UNIT' });
    expect(service.buildWavePlan(tier1, 0)).toEqual([['GUARDIAN_UNIT']]);
    expect(service.buildWavePlan(tier1, 1)).toEqual([['GUARDIAN_UNIT', 'SCYTHE_DRONE']]);

    const tier2Guardian = createMission({ difficulty: 'Tier II (Moderate)', enemyTypeId: 'GUARDIAN_UNIT' });
    expect(service.buildWavePlan(tier2Guardian, 2)).toEqual([
      ['GUARDIAN_UNIT', 'SCYTHE_DRONE'],
      ['GUARDIAN_UNIT', 'EMP_WARDEN']
    ]);

    const tier2Scythe = createMission({ difficulty: 'Tier II (Moderate)', enemyTypeId: 'SCYTHE_DRONE' });
    expect(service.buildWavePlan(tier2Scythe, 2)).toEqual([
      ['SCYTHE_DRONE', 'SCYTHE_DRONE'],
      ['SCYTHE_DRONE', 'GUARDIAN_UNIT']
    ]);

    const tier3 = createMission({ difficulty: 'Tier III (High)', enemyTypeId: 'SCYTHE_DRONE' });
    expect(service.buildWavePlan(tier3, 3)).toEqual([
      ['SCYTHE_DRONE', 'SCYTHE_DRONE'],
      ['SCYTHE_DRONE', 'GUARDIAN_UNIT', 'SCYTHE_DRONE'],
      ['SCYTHE_DRONE', 'PHALANX_TANK', 'EMP_WARDEN']
    ]);

    const tier4 = createMission({ difficulty: 'Tier IV (Extreme)', enemyTypeId: 'EMP_WARDEN' });
    expect(service.buildWavePlan(tier4, 5)).toEqual([
      ['EMP_WARDEN', 'GUARDIAN_UNIT', 'SCYTHE_DRONE'],
      ['EMP_WARDEN', 'PHALANX_TANK', 'EMP_WARDEN'],
      ['PHALANX_TANK', 'EMP_WARDEN', 'EMP_WARDEN']
    ]);
  });

  /**
   * WHY: spawnWaveEntities must place hostiles along far-edge y=90 slots, disambiguate
   * duplicate templates with #1/#2 suffixes, and scale HP/shields by tier and runScale.
   */
  it('should spawn far-edge slots, number duplicate templates, and apply tier/run scaling', () => {
    const tier2 = createMission({ difficulty: 'Tier II (Moderate)', enemyTypeId: 'SCYTHE_DRONE' });
    const twoDupes = service.spawnWaveEntities(tier2, 5, ['SCYTHE_DRONE', 'SCYTHE_DRONE']);

    expect(twoDupes).toHaveLength(2);
    expect(twoDupes[0].position).toEqual({ x: 310, y: 90 });
    expect(twoDupes[1].position).toEqual({ x: 490, y: 90 });
    expect(twoDupes[0].name).toMatch(/#1$/);
    expect(twoDupes[1].name).toMatch(/#2$/);

    // Tier II hpMult=1.6, runScale = min(1.5, 1.0 + 5*0.02) = 1.1
    const baseHp = ENEMY_TEMPLATES['SCYTHE_DRONE'].stats.maxHp;
    expect(twoDupes[0].stats.maxHp).toBe(Math.floor(baseHp * 1.6 * 1.1));

    const threeMixed = service.spawnWaveEntities(
      createMission({ difficulty: 'Tier III (High)' }),
      0,
      ['SCYTHE_DRONE', 'PHALANX_TANK', 'EMP_WARDEN']
    );
    expect(threeMixed.map((e) => e.position.y)).toEqual([90, 90, 90]);
    expect(threeMixed[0].position.x).toBe(160);
    expect(threeMixed[1].position.x).toBe(400);
    expect(threeMixed[2].position.x).toBe(640);
    expect(threeMixed[1].name).not.toMatch(/#\d+$/);
  });
});
