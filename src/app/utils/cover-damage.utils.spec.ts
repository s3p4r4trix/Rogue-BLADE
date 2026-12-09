import { describe, expect, it } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity } from '../models/combat-model';
import { applyCoverHits, computeKineticCoverDamage, isDestructibleCover } from './cover-damage.utils';

const crate = (overrides: Partial<AABB> = {}): AABB => ({
  id: 'crate',
  x: 100,
  y: 100,
  width: 40,
  height: 40,
  zHeight: 44,
  propKind: 'INDUSTRIAL_CRATE',
  hp: 90,
  maxHp: 90,
  ...overrides
});

const pylon: AABB = { id: 'pylon', x: 300, y: 300, width: 40, height: 40, zHeight: 72, propKind: 'ZENITH_PYLON' };

const createDrone = (overrides: Partial<CombatEntity['stats']> = {}, type: CombatEntity['type'] = 'PLAYER'): CombatEntity =>
  ({
    id: 'drone',
    name: 'Drone',
    type,
    position: { x: 0, y: 0 },
    z: 25,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    radius: 12,
    color: '#fff',
    state: 'PURSUING',
    gambits: [],
    gambitCooldowns: {},
    gambitEvalTimer: 0,
    activeGambit: null,
    damageImmunityTimer: 0,
    evasionBonus: 0,
    stateTimer: 0,
    retaliationTimer: 0,
    hitFlash: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      sensorRange: 300,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 0,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 200,
      acceleration: 100,
      weight: 100,
      baseDamage: 40,
      damageType: 'KINETIC',
      critChance: 0,
      critMultiplier: 1.5,
      ...overrides
    }
  }) as CombatEntity;

describe('Destructible Cover damage (core_mechanics.md Section 8.16.10)', () => {
  /**
   * WHY: HP presence is the single switch between breakable and permanent cover. A pylon must never
   * be treated as destructible, or the permanent anchors the player relies on could vanish.
   */
  it('treats only boxes with HP as destructible', () => {
    expect(isDestructibleCover(crate())).toBe(true);
    expect(isDestructibleCover(pylon)).toBe(false);
    expect(isDestructibleCover(crate({ hp: 0 }))).toBe(true);
  });

  /**
   * WHY: Several projectiles and slams can land on one box in the same tick. They must add up, and
   * the box must keep its remaining HP so later ticks continue from it.
   */
  it('sums hits per box and keeps the remaining HP', () => {
    const result = applyCoverHits([crate(), pylon], [
      { obstacleId: 'crate', damage: 10 },
      { obstacleId: 'crate', damage: 15 }
    ]);

    expect(result.destroyed).toEqual([]);
    expect(result.obstacles.find((box) => box.id === 'crate')?.hp).toBe(65);
    expect(result.obstacles).toHaveLength(2);
  });

  /**
   * WHY: A box at exactly 0 HP must leave the obstacle list. Every system reads that list, so this
   * is what removes it from movement, LOS, steering, and projectile blocking.
   */
  it('removes a box whose HP reaches exactly zero and reports it once', () => {
    const result = applyCoverHits([crate(), pylon], [{ obstacleId: 'crate', damage: 90 }]);

    expect(result.obstacles.map((box) => box.id)).toEqual(['pylon']);
    expect(result.destroyed).toHaveLength(1);
    expect(result.destroyed[0]).toMatchObject({ id: 'crate', hp: 0, propKind: 'INDUSTRIAL_CRATE' });
  });

  /**
   * WHY: Overkill (a 5x momentum slam on a weak fence) must not leave negative HP behind or report
   * the same box twice.
   */
  it('handles massive overkill without negative HP or duplicate reports', () => {
    const result = applyCoverHits([crate()], [
      { obstacleId: 'crate', damage: Number.MAX_SAFE_INTEGER },
      { obstacleId: 'crate', damage: 1 }
    ]);

    expect(result.obstacles).toEqual([]);
    expect(result.destroyed).toHaveLength(1);
    expect(result.destroyed[0].hp).toBe(0);
  });

  /**
   * WHY: Projectiles keep hitting permanent cover. Those hits, hits on boxes that already broke, and
   * zero or negative damage must change nothing. The input array is returned as-is so the engine
   * can skip a store patch on most ticks.
   */
  it('ignores permanent boxes, unknown ids, and non-positive damage without copying', () => {
    const obstacles = [crate(), pylon];
    const result = applyCoverHits(obstacles, [
      { obstacleId: 'pylon', damage: 500 },
      { obstacleId: 'missing', damage: 500 },
      { obstacleId: 'crate', damage: 0 },
      { obstacleId: 'crate', damage: -50 }
    ]);

    expect(result.obstacles).toBe(obstacles);
    expect(result.destroyed).toEqual([]);
  });

  /**
   * WHY: An empty tick is the common case and must be free.
   */
  it('returns the same array for an empty hit list or an empty arena', () => {
    const obstacles = [crate()];
    expect(applyCoverHits(obstacles, []).obstacles).toBe(obstacles);
    expect(applyCoverHits([], [{ obstacleId: 'crate', damage: 10 }]).obstacles).toEqual([]);
  });

  /**
   * WHY: Fractional projectile damage (overdrive-free but tier-scaled values) must accumulate without
   * float drift leaving a box alive at 1e-15 HP.
   */
  it('breaks a box after repeated fractional hits that sum to its HP', () => {
    let obstacles = [crate({ hp: 1, maxHp: 1 })];
    for (let hitIndex = 0; hitIndex < 2; hitIndex++) {
      obstacles = applyCoverHits(obstacles, [{ obstacleId: 'crate', damage: 1 / 3 }]).obstacles;
    }
    const final = applyCoverHits(obstacles, [{ obstacleId: 'crate', damage: 1 / 3 + 1e-12 }]);
    expect(final.obstacles).toEqual([]);
  });
});

describe('Kinetic cover slams (core_mechanics.md Section 8.16.10)', () => {
  const gateSpeed = 200 * COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO;

  /**
   * WHY: The roadmap promises cover cracks under heavy Kinetic strikes. The damage must follow the
   * Section 4.2 momentum formula with the inward normal speed: 40 * (1 + 150 * 100 / 10000) = 100.
   */
  it('deals Section 4.2 momentum damage for a Kinetic drone above the strike gate', () => {
    expect(computeKineticCoverDamage(createDrone(), 150)).toBeCloseTo(100);
  });

  /**
   * WHY: The gate is inclusive like the Section 8.6 strike gate, and anything slower is a bump.
   */
  it('applies the strike-speed gate inclusively', () => {
    expect(computeKineticCoverDamage(createDrone(), gateSpeed)).toBeGreaterThan(0);
    expect(computeKineticCoverDamage(createDrone(), gateSpeed - 0.001)).toBe(0);
    expect(computeKineticCoverDamage(createDrone(), 0)).toBe(0);
  });

  /**
   * WHY: The momentum multiplier is capped at 5x everywhere else; an extreme burst must not one-shot
   * cover harder than it could one-shot an enemy.
   */
  it('caps the momentum multiplier at 5x for extreme speeds', () => {
    expect(computeKineticCoverDamage(createDrone(), Number.MAX_SAFE_INTEGER)).toBe(40 * 5);
  });

  /**
   * WHY: Only Kinetic blades crack cover (the Hammer niche). Slashing and Energy blades, hostiles,
   * and recoiling enemies must never damage cover, whatever their speed.
   */
  it('returns zero for non-Kinetic blades and for hostiles', () => {
    expect(computeKineticCoverDamage(createDrone({ damageType: 'SLASHING' }), 500)).toBe(0);
    expect(computeKineticCoverDamage(createDrone({ damageType: 'ENERGY' }), 500)).toBe(0);
    expect(computeKineticCoverDamage(createDrone({}, 'ENEMY'), 500)).toBe(0);
  });
});
