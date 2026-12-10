import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SHURIKEN, createDefaultRoutines } from '../data/hardware-inventory.data';
import { Shuriken } from '../models/hardware-model';
import { MissionContract } from '../models/mission-model';
import { generateArenaLayout } from '../utils/arena-layout.utils';
import { CONTRACT_BOARD_TIERS, RESISTANCE_PROFILES, contractDurationSeconds, contractEnemyTypeId } from '../utils/contract-generation.utils';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { ShurikenStatsService } from './shuriken-stats.service';

/**
 * Battle-simulator regression (core_mechanics.md Sec 8.4 patrol progress watchdog).
 * Arena seed 784981 (sim run 99, Tier I, "Balanced Defense") parked a starter duo under the centre crate:
 * the two drones patrol toward waypoints on opposite sides, each across the other, and ally separation
 * plus crate danger balanced out. Both kept moving (so the stuck escape never fired), never reached a
 * waypoint, and never met the Guardian, so the fight ran to the simulator cap.
 */
describe('Patrol deadlock regression (seed 784981, starter duo, Tier I)', () => {
  const TICK = 1 / 30;
  const DEADLOCK_SEED = 784981;
  /** Solo drones reach the Guardian in about 10 s; 120 s leaves wide margin yet is far below the cap. */
  const ENGAGE_DEADLINE_SECONDS = 120;
  let engine: CombatEngineService;
  let store: InstanceType<typeof CombatStore>;
  let stats: ShurikenStatsService;

  beforeEach(() => {
    // WHY: crits, evasion and AI jitter draw from Math.random; a fixed value keeps the regression deterministic.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    TestBed.configureTestingModule({});
    engine = TestBed.inject(CombatEngineService);
    store = TestBed.inject(CombatStore);
    stats = TestBed.inject(ShurikenStatsService);
  });

  afterEach(() => vi.restoreAllMocks());

  /**
   * WHY: Without a patrol progress watchdog the duo never advances past PATROLLING on this layout and the
   * contract cannot settle, which strands a real player on an unwinnable, unloseable fight.
   * The test fails if no drone leaves PATROLLING (or damages the Guardian) inside the deadline.
   */
  it('engages the Guardian instead of patrolling forever', () => {
    const boardSlot = 0;
    const profile = RESISTANCE_PROFILES[99 % RESISTANCE_PROFILES.length];
    const enemyTypeId = contractEnemyTypeId(boardSlot, profile.type);
    const mission: MissionContract = {
      id: 'sim-0-99',
      targetName: 'Simulation',
      description: '',
      difficulty: CONTRACT_BOARD_TIERS[boardSlot],
      durationSeconds: contractDurationSeconds(boardSlot, 0),
      expectedResistance: profile.label,
      enemyTypeId,
      totalWaves: 1,
      potentialLoot: { polymerMin: 0, polymerMax: 0, scrapMin: 0, scrapMax: 0, creditsBonus: 0 }
    };
    const squad = [0, 1].map(
      (index) => ({ ...DEFAULT_SHURIKEN, id: `sim-${index}`, name: `Sim ${index + 1}`, stats: { ...DEFAULT_SHURIKEN.stats } }) as Shuriken
    );
    const players = squad.map((drone, index) =>
      stats.createPlayerCombatEntity(drone, createDefaultRoutines(), { x: 340 + index * 120, y: 720 }, squad)
    );
    engine.initializeEncounter(players, mission, 0, generateArenaLayout(DEADLOCK_SEED).obstacles);

    let engagedAtSeconds: number | null = null;
    for (let elapsed = 0; elapsed < ENGAGE_DEADLINE_SECONDS && engagedAtSeconds === null; elapsed += TICK) {
      engine.updateTick(TICK);
      const entities = store.entities();
      const anyDroneEngaged = entities.some((entity) => entity.type === 'PLAYER' && entity.state !== 'PATROLLING');
      const guardianHurt = entities.some((entity) => entity.type === 'ENEMY' && entity.stats.hp < entity.stats.maxHp);
      if (anyDroneEngaged || guardianHurt || store.isFinished()) engagedAtSeconds = elapsed;
    }

    expect(engagedAtSeconds).not.toBeNull();
  });
});
