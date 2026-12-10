import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CombatEntity } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { CombatEngineService } from './combat-engine.service';
import { CombatRandomService } from './combat-random.service';
import { CombatStore } from './combat-store';

describe('Seedable combat RNG replay (core_mechanics.md Sec 8.18)', () => {
  let engine: CombatEngineService;
  let store: InstanceType<typeof CombatStore>;
  let combatRandom: CombatRandomService;
  const TICK = 1 / 30;

  /** Fighter with high crit and evasion so every random draw site (crit, evasion, jitter) is exercised. */
  const createFighter = (): CombatEntity => ({
    id: 'p1',
    name: 'Replay Drone',
    type: 'PLAYER',
    position: { x: 400, y: 600 },
    z: 25,
    velocity: { x: 0, y: 0 },
    rotation: -Math.PI / 2,
    radius: 12,
    color: '#06b6d4',
    state: 'PATROLLING',
    squadRole: 'SOLO',
    gambits: [],
    gambitCooldowns: {},
    gambitEvalTimer: 0.2,
    activeGambit: null,
    damageImmunityTimer: 0,
    evasionBonus: 0,
    stateTimer: 0,
    retaliationTimer: 0,
    hitFlash: 0,
    stats: {
      hp: 400,
      maxHp: 400,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 30,
      stealthValue: 0,
      sensorRange: 500,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 200,
      acceleration: 230,
      weight: 100,
      baseDamage: 30,
      damageType: 'SLASHING',
      critChance: 0.5,
      critMultiplier: 2,
      effectiveReactionTime: 0.2,
      baseEffectiveReactionTime: 0.25
    }
  });

  const mission: MissionContract = {
    id: 'm-replay',
    targetName: 'Replay',
    description: 'Replay regression',
    difficulty: 'Tier II (Moderate)',
    durationSeconds: 9999,
    expectedResistance: 'Balanced Defense',
    enemyTypeId: 'SCYTHE_DRONE',
    totalWaves: 1,
    potentialLoot: { polymerMin: 0, polymerMax: 0, scrapMin: 0, scrapMax: 0, creditsBonus: 0 }
  };

  /** Runs a fixed fight and returns a compact fingerprint of every entity after `seconds`. */
  const fingerprint = (seed: number | undefined, seconds = 20): string => {
    engine.initializeEncounter([createFighter()], mission, 0, [], [['SCYTHE_DRONE', 'GUARDIAN_UNIT']], seed);
    for (let step = 0; step < seconds / TICK; step++) engine.updateTick(TICK);
    return JSON.stringify(
      store.entities().map((entity) => [
        entity.id,
        entity.type,
        Math.round(entity.position.x * 1000),
        Math.round(entity.position.y * 1000),
        Math.round(entity.stats.hp * 1000)
      ])
    );
  };

  /** Module-level id seed outlives TestBed; clear it so later specs in the worker get UUID ids. */
  afterEach(() => combatRandom.seed(null));

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(CombatStore);
    engine = TestBed.inject(CombatEngineService);
    combatRandom = TestBed.inject(CombatRandomService);
  });

  /**
   * WHY: The whole point of the seed is that one seed plus one build replays the same strike.
   * If any draw site (crit, evasion, jitter) or entity id still escapes the seeded source, the
   * fingerprints drift and balance comparisons carry hidden noise again.
   */
  it('replays an identical fight from the same seed', () => {
    expect(fingerprint(12345)).toBe(fingerprint(12345));
  });

  /**
   * WHY: A seed that does not change the outcome would make "paired comparison" meaningless.
   * The fixture has 50% crits and 30% evasion over 20 s, so different seeds must diverge.
   */
  it('diverges for different seeds', () => {
    expect(fingerprint(1)).not.toBe(fingerprint(2));
  });

  /**
   * WHY: Live play must stay unseeded (a contract is not a fixed puzzle) and existing specs stub
   * `Math.random`. Omitting the seed must therefore defer to `Math.random` at call time.
   */
  it('uses Math.random when no seed is given', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.25);
    combatRandom.seed(null);
    expect(combatRandom.next()).toBe(0.25);
    randomSpy.mockRestore();
  });

  /**
   * WHY: A seeded encounter followed by an unseeded one (the next live strike) must not inherit
   * the old stream, or every strike after a sim/replay would repeat the same rolls.
   */
  it('returns to unseeded play when the next encounter omits the seed', () => {
    fingerprint(7, 1);
    engine.initializeEncounter([createFighter()], mission, 0, [], [['SCYTHE_DRONE']]);
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(combatRandom.next()).toBe(0.5);
    randomSpy.mockRestore();
    expect(store.enemyEntities()[0].id).toMatch(/^enemy-[0-9a-f-]{36}$/);
  });

  /**
   * WHY: Boundary seeds (0, max uint32, negative) must still yield values inside [0, 1), since
   * rolls are compared with `<=` against percentages.
   */
  it.each([0, 4294967295, -1])('keeps draws inside [0, 1) for seed %i', (seed) => {
    combatRandom.seed(seed);
    for (let draw = 0; draw < 1000; draw++) {
      const value = combatRandom.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    combatRandom.seed(null);
  });
});
