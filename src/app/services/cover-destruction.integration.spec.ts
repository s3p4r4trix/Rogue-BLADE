import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AABB, CombatEntity, Projectile, Vector2D } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';

/**
 * End-to-end Destructible Cover through the real engine and store (core_mechanics.md Section
 * 8.16.10): damage sources, removal from every system that reads `obstacles`, and the shatter event.
 */
describe('Destructible Cover (Section 8.16.10) engine integration', () => {
  let engine: CombatEngineService;
  let store: InstanceType<typeof CombatStore>;
  let sensor: SensorService;
  const TICK = 1 / 30;

  const crate: AABB = {
    id: 'crate-1',
    x: 380,
    y: 380,
    width: 40,
    height: 40,
    zHeight: 44,
    propKind: 'INDUSTRIAL_CRATE',
    hp: 30,
    maxHp: 30
  };
  const pylon: AABB = { id: 'pylon-1', x: 380, y: 380, width: 40, height: 40, zHeight: 72, propKind: 'ZENITH_PYLON' };

  const mission: MissionContract = {
    id: 'm-cover',
    targetName: 'Cover Range',
    description: 'Destructible cover integration',
    difficulty: 'Tier I (Low)',
    durationSeconds: 9999,
    expectedResistance: 'Balanced Defense',
    enemyTypeId: 'GUARDIAN_UNIT',
    totalWaves: 1,
    potentialLoot: { polymerMin: 0, polymerMax: 0, scrapMin: 0, scrapMax: 0, creditsBonus: 0 }
  };

  const createDrone = (position: Vector2D, velocity: Vector2D, stats: Partial<CombatEntity['stats']> = {}): CombatEntity => ({
    id: 'p1',
    name: 'Drone-p1',
    type: 'PLAYER',
    position,
    z: 25,
    velocity,
    rotation: 0,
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
      hp: 1e9,
      maxHp: 1e9,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      sensorRange: 400,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 300,
      acceleration: 230,
      weight: 100,
      baseDamage: 40,
      damageType: 'KINETIC',
      critChance: 0,
      critMultiplier: 1.5,
      effectiveReactionTime: 0.2,
      baseEffectiveReactionTime: 0.25,
      ...stats
    }
  });

  /** Hostile bolt flying straight down into the box from just above it. */
  const boltInto = (box: AABB, index: number, damage: number): Projectile => ({
    id: `bolt-${index}`,
    position: { x: box.x + box.width / 2, y: box.y - 4 },
    velocity: { x: 0, y: 300 },
    damage,
    damageType: 'ENERGY',
    sourceId: 'hostile-x',
    sourceType: 'ENEMY',
    radius: 3
  });

  /** Parks the drone far away and starts an encounter with no hostiles. */
  const startRange = (obstacles: AABB[], drone = createDrone({ x: 400, y: 740 }, { x: 0, y: 0 }, { maxSpeed: 0 })): void => {
    engine.initializeEncounter([drone], mission, 0, obstacles, [[]]);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(CombatStore);
    engine = TestBed.inject(CombatEngineService);
    sensor = TestBed.inject(SensorService);
    store.reset();
  });

  /**
   * WHY: Sustained fire is one of the two promised ways cover breaks. Raw projectile damage must
   * wear the crate down tick by tick: 2 bolts of 10 leave it standing at 10 HP.
   */
  it('wears cover down with raw projectile damage and keeps it standing until HP runs out', () => {
    startRange([crate]);
    store.setProjectiles(Array.from({ length: 2 }, (_, index) => boltInto(crate, index, 10)));

    engine.updateTick(TICK);

    expect(store.projectiles()).toEqual([]);
    expect(store.obstacles()).toHaveLength(1);
    expect(store.obstacles()[0].hp).toBe(10);
  });

  /**
   * WHY: The finishing bolt must remove the crate from the obstacle list in the same tick, emit one
   * COVER_DESTROYED event for the shatter visual, and log it. Removal is what lets the next shot
   * through and opens LOS, so LOS through the old footprint must be clear afterwards.
   */
  it('removes broken cover, emits one shatter event, and opens LOS through its footprint', () => {
    startRange([crate]);
    const observer = { ...store.entities()[0], position: { x: 400, y: 300 } };
    expect(sensor.checkLineOfSight(observer, { x: 400, y: 500 }, store.obstacles())).toBe(false);

    store.setProjectiles(Array.from({ length: 3 }, (_, index) => boltInto(crate, index, 10)));
    engine.updateTick(TICK);

    expect(store.obstacles()).toEqual([]);
    const shatterEvents = store.combatEvents().filter((event) => event.type === 'COVER_DESTROYED');
    expect(shatterEvents).toHaveLength(1);
    expect(shatterEvents[0]).toMatchObject({ obstacleId: 'crate-1', propKind: 'INDUSTRIAL_CRATE', width: 40, zHeight: 44 });
    expect(store.logs().some((line) => line.includes('[COVER] Industrial Crate destroyed.'))).toBe(true);
    expect(sensor.checkLineOfSight(observer, { x: 400, y: 500 }, store.obstacles())).toBe(true);

    // A bolt fired on the next tick now flies through the empty footprint.
    store.setProjectiles([boltInto(crate, 99, 10)]);
    engine.updateTick(TICK);
    expect(store.projectiles()).toHaveLength(1);
  });

  /**
   * WHY: Permanent props are the map's anchors. No amount of fire may break a pylon, and its
   * missing HP field must never be read as zero.
   */
  it('never breaks permanent cover', () => {
    startRange([pylon]);
    store.setProjectiles(Array.from({ length: 50 }, (_, index) => boltInto(pylon, index, 1000)));

    engine.updateTick(TICK);

    expect(store.obstacles()).toEqual([pylon]);
    expect(store.combatEvents().some((event) => event.type === 'COVER_DESTROYED')).toBe(false);
  });

  /**
   * WHY: The Hammer niche. A Kinetic drone slamming the crate head-on at 300 u/s deals
   * 40 * min(3, 1 + 300 * 100 / 30000) = 80 damage, so this build breaks a 55 HP wreck in one slam (light or slow Hammer builds may need two).
   */
  it('breaks a wreck with one head-on Kinetic slam at strike speed', () => {
    startRange([{ ...crate, propKind: 'WRECKED_VEHICLE', zHeight: 36, hp: 55, maxHp: 55 }], createDrone({ x: 400, y: 380 - 12 - 4 }, { x: 0, y: 300 }));

    engine.updateTick(TICK);

    expect(store.obstacles()).toEqual([]);
    expect(store.combatEvents().filter((event) => event.type === 'COVER_DESTROYED')).toHaveLength(1);
  });

  /**
   * WHY: Only Kinetic blades crack cover. The same slam with a Slashing blade must bounce off and
   * leave the crate at full HP.
   */
  it('leaves cover untouched when a Slashing drone slams it', () => {
    startRange([crate], createDrone({ x: 400, y: 380 - 12 - 4 }, { x: 0, y: 300 }, { damageType: 'SLASHING' }));

    engine.updateTick(TICK);

    expect(store.obstacles()).toEqual([crate]);
  });

  /**
   * WHY: A Kinetic drone drifting into cover below the strike gate is a bump, not a slam.
   */
  it('ignores a slow Kinetic bump below the strike-speed gate', () => {
    startRange([crate], createDrone({ x: 400, y: 380 - 12 - 2 }, { x: 0, y: 90 }));

    engine.updateTick(TICK);

    expect(store.obstacles()[0].hp).toBe(30);
  });
});
