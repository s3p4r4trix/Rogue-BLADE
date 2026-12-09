import { describe, expect, it } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ArenaHazardZone, CombatEntity } from '../models/combat-model';
import { describeHazardCounts, getHazardKindsAt, isInsideHazard, resolveSensorRange } from './arena-hazard.utils';
import { resolveEntitySpeedCap } from './navigation.utils';

const jammer: ArenaHazardZone = { id: 'hazard-0', kind: 'EMP_JAMMER', center: { x: 300, y: 400 }, radius: 70 };
const well: ArenaHazardZone = { id: 'hazard-1', kind: 'GRAVITY_WELL', center: { x: 500, y: 400 }, radius: 60 };

const createEntity = (overrides: Partial<CombatEntity> = {}): CombatEntity => ({
  id: 'p1',
  name: 'Drone-p1',
  type: 'PLAYER',
  position: { x: 400, y: 400 },
  z: 25,
  velocity: { x: 0, y: 0 },
  rotation: 0,
  radius: 12,
  color: '#06b6d4',
  state: 'PURSUING',
  gambits: [],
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
    sensorRange: 400,
    energy: 100,
    maxEnergy: 100,
    energyRegen: 10,
    energyDrain: 0,
    speed: 0,
    maxSpeed: 200,
    acceleration: 400,
    weight: 100,
    baseDamage: 20,
    damageType: 'SLASHING',
    critChance: 0,
    critMultiplier: 1.5
  },
  ...overrides
});

describe('arena-hazard.utils (core_mechanics.md Section 8.17)', () => {
  /**
   * WHY: Membership is the single gate for every hazard effect. The boundary must count as inside
   * (the documented rule is `dist <= radius`), and a point just past it must not, or a unit hugging
   * the rim would flicker in and out of the effect between ticks.
   */
  it('treats the rim as inside and anything past it as outside', () => {
    expect(getHazardKindsAt({ x: 370, y: 400 }, [jammer, well])).toEqual(['EMP_JAMMER']);
    expect(getHazardKindsAt({ x: 370.001, y: 400 }, [jammer, well])).toEqual([]);
    expect(getHazardKindsAt({ x: 500, y: 400 }, [jammer, well])).toEqual(['GRAVITY_WELL']);
    expect(getHazardKindsAt({ x: 400, y: 400 }, [])).toEqual([]);
  });

  /**
   * WHY: Entities built before hazards existed (saves, test fixtures, enemy templates) carry no
   * `activeHazards` field. Reading it must default to "outside", never throw or count as jammed.
   */
  it('treats a missing activeHazards field as outside every zone', () => {
    const legacy = createEntity();
    expect(isInsideHazard(legacy, 'EMP_JAMMER')).toBe(false);
    expect(resolveSensorRange(legacy)).toBe(400);
    expect(resolveEntitySpeedCap(legacy)).toBe(200);
  });

  /**
   * WHY: A jammed unit must lose 40% of its sensor reach, and units without a sensor still fall back
   * to the default radar range before the cut, so jammers blind every build the same way.
   */
  it('cuts sensor range by the jammer multiplier, including the default radar fallback', () => {
    const jammed = createEntity({ activeHazards: ['EMP_JAMMER'] });
    expect(resolveSensorRange(jammed)).toBeCloseTo(400 * COMBAT_CONFIG.HAZARDS.JAMMER_SENSOR_RANGE_MULT);
    const noSensor = createEntity({ activeHazards: ['EMP_JAMMER'], stats: { ...jammed.stats, sensorRange: 0 } });
    expect(resolveSensorRange(noSensor)).toBeCloseTo(COMBAT_CONFIG.RANGES.RADAR_RANGE * 0.6);
    expect(resolveSensorRange(createEntity({ activeHazards: ['GRAVITY_WELL'] }))).toBe(400);
  });

  /**
   * WHY: The well must cut whichever cap applies, or a Gambit burst or emergency flee would skip
   * the hazard entirely. The cut must also stay above the 40% strike gate so units can still fight
   * inside a well.
   */
  it('multiplies base, Gambit, and flee speed caps by the well multiplier', () => {
    const wellMult = COMBAT_CONFIG.HAZARDS.GRAVITY_WELL_SPEED_MULT;
    const inWell = createEntity({ activeHazards: ['GRAVITY_WELL'] });
    expect(resolveEntitySpeedCap(inWell)).toBeCloseTo(200 * wellMult);

    const dashing = createEntity({
      activeHazards: ['GRAVITY_WELL'],
      activeGambit: { actionId: 'act_piercing_dash', remainingDuration: 0.5 }
    });
    expect(resolveEntitySpeedCap(dashing)).toBeCloseTo(200 * 1.5 * wellMult);

    const fleeing = createEntity({ activeHazards: ['GRAVITY_WELL'], state: 'FLEEING' });
    expect(resolveEntitySpeedCap(fleeing)).toBeCloseTo(200 * COMBAT_CONFIG.SWARM.FLEE_SPEED_MULT * wellMult);

    expect(wellMult).toBeGreaterThan(COMBAT_CONFIG.PHYSICS.MIN_STRIKE_SPEED_RATIO);
  });

  /**
   * WHY: The HUD label tells the player what the floor will do before contact. It must pluralize
   * correctly, keep a stable kind order, and say nothing when a layout has no hazards.
   */
  it('describes hazard counts in a stable order with correct plurals', () => {
    expect(describeHazardCounts([])).toEqual([]);
    expect(describeHazardCounts([well, jammer, { ...jammer, id: 'hazard-2' }])).toEqual([
      '2 jammers',
      '1 gravity well'
    ]);
  });
});
