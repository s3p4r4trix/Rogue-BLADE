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
    enemyTypeId: 'SCYTHE_DRONE'
  };

  beforeEach(() => {
    // Pin the payout roll to the table value (factor 1.0); variance has its own tests.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    mockPlayerStore = {
      autoScrapTier: vi.fn(() => 0),
      addResources: vi.fn(),
      incrementSuccessfulRuns: vi.fn(),
      incrementFailedRuns: vi.fn(),
      resources: vi.fn(() => ({ credits: 640, scrap: 310, polymer: 90, zenithData: 12 })),
      wipeRunResources: vi.fn(),
      tickThreat: vi.fn(),
      resetThreat: vi.fn()
    };

    mockWorkshopStore = {
      availableShurikens: vi.fn(() => []),
      recordCombatStats: vi.fn(),
      setHullHp: vi.fn(),
      scrapDrones: vi.fn(),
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
    expect(settlement.polymerEarned).toBe(6); // Tier I pays 12, half converted
    expect(settlement.scrapEarned).toBe(46); // 40 + 6 converted
    expect(settlement.convertedPolymerToScrap).toBe(6);
    expect(settlement.creditsEarned).toBe(60);
    expect(mockPlayerStore.addResources).toHaveBeenCalledWith({
      polymer: 6,
      scrap: 46,
      credits: 60,
      zenithData: 2 // 0 kills * 1 + 1 cleared wave * 2
    });
    expect(settlement.zenithDataEarned).toBe(2);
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
      gambitImpact: {},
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
      gambitImpact: {},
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
    expect(settlement.scrapEarned).toBe(15); // floor(0.25 * 40) = 10, floored up to 15
    expect(settlement.creditsEarned).toBe(10); // floor(0.15 * 60) = 9, floored up to 10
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

    expect(settlement.scrapEarned).toBe(Math.floor(15 * 1.4));
    expect(settlement.creditsEarned).toBe(Math.floor(10 * 1.4));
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
        gambitImpact: [],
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
        gambitImpact: [],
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
      gambitImpact: {},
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
    expect(settlement.zenithDataEarned).toBe(4 * 1 + 2 * 2);
    expect(mockPlayerStore.addResources).toHaveBeenCalledWith({
      polymer: 0,
      scrap: 0,
      credits: 0,
      zenithData: 8
    });
    expect(settlement.creditsLost).toBe(640);
    expect(settlement.scrapLost).toBe(310);
    expect(mockPlayerStore.wipeRunResources).toHaveBeenCalledTimes(1);
    expect(mockWorkshopStore.wipeSquad).toHaveBeenCalledTimes(1);
    // A wipe resets the Threat Bar instead of ticking it (core_mechanics.md Sections 6.0, 6.7.3 step 6b).
    expect(mockPlayerStore.resetThreat).toHaveBeenCalledTimes(1);
    expect(mockPlayerStore.tickThreat).not.toHaveBeenCalled();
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
    // A retreat or loss that leaves a drone alive still adds exactly one Threat Bar tick (Section 6.0).
    expect(mockPlayerStore.tickThreat).toHaveBeenCalledTimes(1);
    expect(mockPlayerStore.resetThreat).not.toHaveBeenCalled();
  });

  /**
   * WHY: core_mechanics.md 6.8.2. Loot is a table keyed by tier only (random pinned to the mean here), so a contract's
   * history or the squad's gear can never inflate a payout again.
   */
  it.each([
    ['Tier I (Low)', { credits: 60, scrap: 40, polymer: 12 }],
    ['Tier II (Moderate)', { credits: 150, scrap: 100, polymer: 30 }],
    ['Tier III (High)', { credits: 320, scrap: 220, polymer: 60 }],
    ['Tier IV (Extreme)', { credits: 600, scrap: 600, polymer: 110 }]
  ] as const)('should pay the fixed %s win loot', (difficulty, loot) => {
    const settlement = service.settleStrike({ ...sampleMission, difficulty }, true, 20, [buildDrone('shuriken-01', 50)], 'Zenith');

    expect(settlement.creditsEarned).toBe(loot.credits);
    expect(settlement.scrapEarned).toBe(loot.scrap);
    expect(settlement.polymerEarned).toBe(loot.polymer);
  });

  /** WHY: 6.8.2 variance. Wins roll each currency in +/-20% of the table on their own, defeat salvage never rolls. */
  it('should vary each currency independently within 20% and keep defeat salvage on the table mean', () => {
    const rolls = [0, 1, 0.5]; // credits low, scrap high, polymer exact
    vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);

    const win = service.settleStrike(sampleMission, true, 20, [buildDrone('shuriken-01', 50)], 'Zenith');

    expect(win.creditsEarned).toBe(48); // 60 * 0.8
    expect(win.scrapEarned).toBe(48); // 40 * 1.2
    expect(win.polymerEarned).toBe(12);

    vi.spyOn(Math, 'random').mockReturnValue(0);
    const defeat = service.settleStrike(sampleMission, false, 20, [buildDrone('shuriken-01', 5)], 'Zenith');
    expect(defeat.scrapEarned).toBe(15);
    expect(defeat.creditsEarned).toBe(10);
  });

  /**
   * WHY: core_mechanics.md 6.8.2. Defeat salvage is a floored share of the tier's win payout.
   */
  it('should derive Tier III defeat salvage from the fixed win loot', () => {
    const settlement = service.settleStrike(
      { ...sampleMission, difficulty: 'Tier III (High)' },
      false,
      20,
      [buildDrone('shuriken-01', 5)],
      'Zenith',
      { wavesCleared: 0, totalWaves: 3 }
    );

    expect(settlement.scrapEarned).toBe(55); // floor(0.25 * 220)
    expect(settlement.creditsEarned).toBe(48); // floor(0.15 * 320)
    expect(settlement.polymerEarned).toBe(0);
  });

  /**
   * WHY: core_mechanics.md 6.8.3. Hull HP persists raw (not rounded) for survivors, and a drone
   * at 0 HP is scrapped even though the squad lives on.
   */
  it('should persist raw survivor hull HP and scrap destroyed drones when the squad survives', () => {
    const settlement = service.settleStrike(
      sampleMission,
      true,
      20,
      [buildDrone('shuriken-01', 33.7), buildDrone('shuriken-02', 0)],
      'Zenith'
    );

    expect(settlement.squadWiped).toBe(false);
    expect(mockWorkshopStore.setHullHp).toHaveBeenCalledTimes(1);
    expect(mockWorkshopStore.setHullHp).toHaveBeenCalledWith('shuriken-01', 33.7);
    expect(mockWorkshopStore.scrapDrones).toHaveBeenCalledWith(['shuriken-02']);
    expect(settlement.scrappedDroneIds).toEqual(['shuriken-02']);
    expect(settlement.repairScrapDue).toBe(Math.ceil((STARTER_MAX_HP - 33.7) * 0.5));
    expect(mockWorkshopStore.wipeSquad).not.toHaveBeenCalled();
  });

  /**
   * WHY: Hull persists, so career `lostHealth` must be this strike's drop from the stored start HP;
   * counting distance from full would recount unrepaired damage every strike.
   */
  it('should record lost health from the stored starting hull, not from full', () => {
    mockWorkshopStore.availableShurikens.mockReturnValue([{ ...DEFAULT_SHURIKEN, id: 's1', hp: 50 }]);

    service.settleStrike(sampleMission, true, 20, [buildDrone('s1', 40)], 'Zenith');

    expect(mockWorkshopStore.recordCombatStats).toHaveBeenCalledWith('s1', expect.objectContaining({ lostHealth: 10 }));
  });

  /**
   * WHY: A total wipe resets the hangar through wipeSquad, so no per-drone hull or scrap call is needed.
   */
  it('should not persist hull or scrap individually on a total wipe', () => {
    const settlement = service.settleStrike(sampleMission, false, 20, [buildDrone('shuriken-01', 0)], 'Zenith');

    expect(settlement.squadWiped).toBe(true);
    expect(settlement.scrappedDroneIds).toEqual([]);
    expect(mockWorkshopStore.setHullHp).not.toHaveBeenCalled();
    expect(mockWorkshopStore.scrapDrones).not.toHaveBeenCalled();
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
