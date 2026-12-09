import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MissionContract } from '../models/mission-model';
import { PlayerStore } from './player.store';
import { ScrapFilterService } from './scrap-filter.service';
import { ShurikenStatsService } from './shuriken-stats.service';
import { DEFAULT_SHURIKEN } from '../data/hardware-inventory.data';

/** Starter hull HP, read from the catalog so balance changes do not break settlement math checks. */
const STARTER_MAX_HP = DEFAULT_SHURIKEN.hull!.maxHp;
import { StrikeRewardService } from './strike-reward.service';
import { WorkshopStore } from './workshop.store';

describe('StrikeRewardService', () => {
  let service: StrikeRewardService;
  let mockPlayerStore: any;
  let mockWorkshopStore: any;
  const statsService = new ShurikenStatsService();

  const sampleMission: MissionContract = {
    id: 'm1',
    targetName: 'Zenith Outpost',
    description: 'Test mission',
    difficulty: 'Tier I (Low)',
    durationSeconds: 60,
    expectedResistance: 'Light',
    enemyTypeId: 'SCYTHE_DRONE',
    potentialLoot: {
      polymerMin: 80,
      polymerMax: 80,
      scrapMin: 100,
      scrapMax: 100,
      creditsBonus: 200
    }
  };

  beforeEach(() => {
    mockPlayerStore = {
      autoScrapTier: vi.fn(() => 0),
      addResources: vi.fn(),
      incrementSuccessfulRuns: vi.fn(),
      incrementFailedRuns: vi.fn(),
      resources: vi.fn(() => ({ credits: 640, scrap: 310, polymer: 90, zenithData: 12 })),
      wipeRunResources: vi.fn()
    };

    mockWorkshopStore = {
      recordCombatStats: vi.fn(),
      wipeSquad: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        StrikeRewardService,
        ScrapFilterService,
        { provide: PlayerStore, useValue: mockPlayerStore },
        { provide: WorkshopStore, useValue: mockWorkshopStore }
      ]
    });

    service = TestBed.inject(StrikeRewardService);
  });

  /**
   * WHY: Victory must grant contract loot to PlayerStore, apply Auto-Scrap conversion when active,
   * increment successfulRuns, and record drone combat telemetry.
   */
  it('should award contract loot, apply Auto-Scrap conversion, and record stats on Victory', () => {
    mockPlayerStore.autoScrapTier.mockReturnValue(2); // 50% Polymer -> Scrap
    const playerEntity = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 's1', name: 'Drone' },
      [],
      { x: 100, y: 700 }
    );
    playerEntity.stats.hp = 60;

    const settlement = service.settleStrike(sampleMission, true, 18.4, playerEntity, 'Scythe');

    expect(settlement.success).toBe(true);
    expect(settlement.polymerEarned).toBe(40); // 80 * 0.5
    expect(settlement.scrapEarned).toBe(140); // 100 + 40 converted
    expect(settlement.convertedPolymerToScrap).toBe(40);
    expect(settlement.creditsEarned).toBe(200);
    expect(mockPlayerStore.addResources).toHaveBeenCalledWith({
      polymer: 40,
      scrap: 140,
      credits: 200,
      zenithData: 5 // 0 kills * 2 + 1 cleared wave * 5
    });
    expect(settlement.zenithDataEarned).toBe(5);
    expect(settlement.squadWiped).toBe(false);
    expect(mockPlayerStore.wipeRunResources).not.toHaveBeenCalled();
    expect(mockPlayerStore.incrementSuccessfulRuns).toHaveBeenCalledTimes(1);
    expect(mockWorkshopStore.recordCombatStats).toHaveBeenCalledWith('s1', {
      enemiesKilled: 0,
      lostHealth: STARTER_MAX_HP - 60,
      timeOnline: 18
    });
  });

  /**
   * WHY: Milestone 2.7 replaces the placeholder `success ? wavesCleared : 0` with real per-drone
   * final-blow kills even across multi-drone squads or retreats after Wave 1 kills.
   */
  it('should persist real per-drone kills to WorkshopStore instead of wavesCleared placeholder', () => {
    const killerDrone = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 's1', name: 'Alpha' },
      [],
      { x: 200, y: 720 }
    );
    killerDrone.telemetry = {
      damageDealt: 180,
      kills: 2,
      damageTaken: 35,
      hitsEvaded: 3,
      gambitsTriggered: 4,
      gambitCounts: { act_hit_and_run: 3, act_evasive_orbit: 1 },
      emergencyReboots: 1
    };

    const supportDrone = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 's2', name: 'Beta' },
      [],
      { x: 400, y: 720 }
    );
    supportDrone.telemetry = {
      damageDealt: 40,
      kills: 0,
      damageTaken: 80,
      hitsEvaded: 1,
      gambitsTriggered: 0,
      gambitCounts: {},
      emergencyReboots: 0
    };
    supportDrone.stats.hp = 0;

    const settlement = service.settleStrike(
      { ...sampleMission, totalWaves: 2 },
      false,
      42,
      [killerDrone, supportDrone],
      'Zenith',
      { wavesCleared: 1, totalWaves: 2 }
    );

    expect(mockWorkshopStore.recordCombatStats).toHaveBeenNthCalledWith(1, 's1', {
      enemiesKilled: 2,
      lostHealth: 0,
      timeOnline: 42
    });
    expect(mockWorkshopStore.recordCombatStats).toHaveBeenNthCalledWith(2, 's2', {
      enemiesKilled: 0,
      lostHealth: STARTER_MAX_HP,
      timeOnline: 42
    });
    expect(settlement.droneOutcomes?.[0]).toMatchObject({
      damageDealt: 180,
      kills: 2,
      damageTaken: 35,
      hitsEvaded: 3,
      gambitsTriggered: 4,
      topGambitActionId: 'act_hit_and_run',
      emergencyReboots: 1
    });
    expect(settlement.droneOutcomes?.[1]).toMatchObject({
      damageDealt: 40,
      kills: 0,
      damageTaken: 80,
      hitsEvaded: 1,
      gambitsTriggered: 0,
      topGambitActionId: null,
      emergencyReboots: 0
    });
  });

  /**
   * WHY: Early-game defeat must still yield partial Scrap and Credits salvage so players
   * with zero starting resources can never get permanently soft-locked out of Genesis upgrades.
   */
  it('should award partial salvage floor and increment failedRuns on Defeat', () => {
    const settlement = service.settleStrike(sampleMission, false, 30, undefined, 'Scythe');

    expect(settlement.success).toBe(false);
    expect(settlement.polymerEarned).toBe(0);
    expect(settlement.scrapEarned).toBe(25); // 100 * 0.25
    expect(settlement.creditsEarned).toBe(30); // 200 * 0.15
    expect(mockPlayerStore.incrementFailedRuns).toHaveBeenCalledTimes(1);
    expect(mockWorkshopStore.recordCombatStats).not.toHaveBeenCalled();
  });

  /**
   * WHY: core_mechanics.md Sec 6.4 scales defeat salvage by (1 + wavesCleared * 0.20)
   * and aggregates hull/telemetry across all deployed squad drones.
   */
  it('should scale defeat salvage by wavesCleared (1 + wavesCleared * 0.20) and aggregate squad hull', () => {
    const drone1 = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 's1', name: 'Alpha' },
      [],
      { x: 300, y: 720 }
    );
    const drone2 = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 's2', name: 'Beta' },
      [],
      { x: 500, y: 720 }
    );
    drone1.stats.hp = 20;
    drone2.stats.hp = 0;

    // 2 waves cleared => 1 + 2 * 0.20 = 1.40x salvage
    const settlement = service.settleStrike(
      { ...sampleMission, totalWaves: 3 },
      false,
      45,
      [drone1, drone2],
      'Zenith Bastion',
      { wavesCleared: 2, totalWaves: 3 }
    );

    expect(settlement.scrapEarned).toBe(Math.floor(25 * 1.4));
    expect(settlement.creditsEarned).toBe(Math.floor(30 * 1.4));
    expect(settlement.hullRemaining).toBe(20);
    expect(settlement.maxHull).toBe(STARTER_MAX_HP * 2);
    expect(settlement.wavesCleared).toBe(2);
    expect(settlement.totalWaves).toBe(3);
    expect(mockWorkshopStore.recordCombatStats).toHaveBeenCalledTimes(2);
  });

  /**
   * WHY: StrikeReport renders per-drone outcome rows distinguishing WITHDRAWN from DESTROYED.
   */
  it('should record droneOutcomes with WITHDRAWN and DESTROYED statuses', () => {
    const withdrawnDrone = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 'shuriken-01', name: 'Alpha' },
      [],
      { x: 200, y: 720 }
    );
    withdrawnDrone.squadRole = 'MASTER';
    withdrawnDrone.stats.hp = 12;
    withdrawnDrone.state = 'WITHDRAWN';

    const destroyedDrone = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, id: 'shuriken-02', name: 'Beta' },
      [],
      { x: 400, y: 720 }
    );
    destroyedDrone.squadRole = 'SLAVE';
    destroyedDrone.stats.hp = 0;

    const settlement = service.settleStrike(
      sampleMission,
      false,
      25,
      [withdrawnDrone, destroyedDrone],
      'Zenith',
      { wavesCleared: 0, totalWaves: 1 }
    );

    expect(settlement.droneOutcomes).toEqual([
      {
        id: 'shuriken-01',
        name: 'Alpha',
        squadRole: 'MASTER',
        hp: 12,
        maxHp: STARTER_MAX_HP,
        status: 'WITHDRAWN',
        damageDealt: 0,
        kills: 0,
        damageTaken: 0,
        hitsEvaded: 0,
        gambitsTriggered: 0,
        topGambitActionId: null,
        emergencyReboots: 0
      },
      {
        id: 'shuriken-02',
        name: 'Beta',
        squadRole: 'SLAVE',
        hp: 0,
        maxHp: STARTER_MAX_HP,
        status: 'DESTROYED',
        damageDealt: 0,
        kills: 0,
        damageTaken: 0,
        hitsEvaded: 0,
        gambitsTriggered: 0,
        topGambitActionId: null,
        emergencyReboots: 0
      }
    ]);
  });

  /** Builds a starter-kit combat entity with the given hull and kill count. */
  const buildDrone = (id: string, hp: number, kills = 0, state: 'WITHDRAWN' | 'PATROLLING' = 'PATROLLING') => {
    const drone = statsService.createPlayerCombatEntity({ ...DEFAULT_SHURIKEN, id, name: id }, [], { x: 300, y: 720 });
    drone.stats.hp = hp;
    drone.state = state;
    drone.telemetry = {
      damageDealt: 0,
      kills,
      damageTaken: 0,
      hitsEvaded: 0,
      gambitsTriggered: 0,
      gambitCounts: {},
      emergencyReboots: 0
    };
    return drone;
  };

  /**
   * WHY: core_mechanics.md 6.7.3. A total squad wipe must zero run-bound Credits/Scrap and reset
   * the hangar, but still pay permanent Zenith Data. Salvage Credits/Scrap must be forfeited rather
   * than awarded and then erased, or the report would claim income the player never keeps.
   */
  it('should forfeit salvage, keep Zenith Data, and wipe run resources and squad on a total wipe', () => {
    const settlement = service.settleStrike(
      { ...sampleMission, totalWaves: 3 },
      false,
      50,
      [buildDrone('shuriken-01', 0, 3), buildDrone('shuriken-02', -12, 1)],
      'Zenith',
      { wavesCleared: 2, totalWaves: 3 }
    );

    expect(settlement.squadWiped).toBe(true);
    expect(settlement.creditsEarned).toBe(0);
    expect(settlement.scrapEarned).toBe(0);
    expect(settlement.zenithDataEarned).toBe(4 * 2 + 2 * 5);
    expect(mockPlayerStore.addResources).toHaveBeenCalledWith({
      polymer: 0,
      scrap: 0,
      credits: 0,
      zenithData: 18
    });
    expect(settlement.creditsLost).toBe(640);
    expect(settlement.scrapLost).toBe(310);
    expect(mockPlayerStore.wipeRunResources).toHaveBeenCalledTimes(1);
    expect(mockWorkshopStore.wipeSquad).toHaveBeenCalledTimes(1);
  });

  /**
   * WHY: The wipe must run after career telemetry is recorded, otherwise kills by the drones
   * it scraps would be written to drones that no longer exist and silently lost.
   */
  it('should record combat stats before wiping the squad', () => {
    service.settleStrike(sampleMission, false, 20, [buildDrone('shuriken-01', 0, 1)], 'Zenith');

    const recordOrder = mockWorkshopStore.recordCombatStats.mock.invocationCallOrder[0];
    const wipeOrder = mockWorkshopStore.wipeSquad.mock.invocationCallOrder[0];
    expect(recordOrder).toBeLessThan(wipeOrder);
  });

  /**
   * WHY: The player chose "only a full squad wipe ends the run". A drone that withdrew alive,
   * a tactical retreat with living drones, or an empty deployment must never trigger the wipe.
   */
  it.each([
    ['one drone withdrew alive', [buildDrone('shuriken-01', 0), buildDrone('shuriken-02', 9, 0, 'WITHDRAWN')]],
    ['tactical retreat with a living drone', [buildDrone('shuriken-01', 1)]],
    ['no deployed drones', undefined]
  ])('should not wipe when %s', (_label, entities) => {
    const settlement = service.settleStrike(sampleMission, false, 20, entities, 'Zenith');

    expect(settlement.squadWiped).toBe(false);
    expect(settlement.creditsEarned).toBeGreaterThan(0);
    expect(settlement.creditsLost).toBe(0);
    expect(mockPlayerStore.wipeRunResources).not.toHaveBeenCalled();
    expect(mockWorkshopStore.wipeSquad).not.toHaveBeenCalled();
  });

  /**
   * WHY: A victory can never be a wipe, even if a buggy end state reports every hull at 0.
   */
  it('should never wipe on victory even when every hull reads zero', () => {
    const settlement = service.settleStrike(sampleMission, true, 20, [buildDrone('shuriken-01', 0)], 'Zenith');

    expect(settlement.squadWiped).toBe(false);
    expect(mockWorkshopStore.wipeSquad).not.toHaveBeenCalled();
  });
});
