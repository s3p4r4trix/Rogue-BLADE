import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ArenaHazardZone, CombatEntity } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';
import { SteeringService } from './steering.service';

const createUnit = (id: string, overrides: Partial<CombatEntity> = {}): CombatEntity => ({
  id,
  name: `Unit-${id}`,
  type: 'PLAYER',
  position: { x: 400, y: 700 },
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
    energy: 50,
    maxEnergy: 100,
    energyRegen: 10,
    energyDrain: 0,
    speed: 0,
    maxSpeed: 230,
    acceleration: 230,
    weight: 100,
    baseDamage: 25,
    damageType: 'SLASHING',
    critChance: 0,
    critMultiplier: 1.5,
    effectiveReactionTime: 0.2,
    baseEffectiveReactionTime: 0.25
  },
  ...overrides
});

const mission: MissionContract = {
  id: 'm-hazard',
  targetName: 'Hazard Probe',
  description: 'Hazard zone integration',
  difficulty: 'Tier I (Low)',
  durationSeconds: 120,
  expectedResistance: 'Balanced Defense',
  enemyTypeId: 'SCYTHE_DRONE',
  potentialLoot: { polymerMin: 1, polymerMax: 1, scrapMin: 1, scrapMax: 1, creditsBonus: 0 }
};

describe('Arena hazard zones in the live simulation (core_mechanics.md Section 8.17)', () => {
  let engine: CombatEngineService;
  let store: InstanceType<typeof CombatStore>;
  let sensor: SensorService;
  let steering: SteeringService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(CombatStore);
    engine = TestBed.inject(CombatEngineService);
    sensor = TestBed.inject(SensorService);
    steering = TestBed.inject(SteeringService);
    store.reset();
  });

  const startWith = (drone: CombatEntity, hazards: ArenaHazardZone[]): void => {
    engine.initializeEncounter([drone], mission, 0, { obstacles: [], hazards }, [['SCYTHE_DRONE']]);
  };
  const playerAfterTick = (deltaTime: number): CombatEntity => {
    engine.updateTick(deltaTime);
    return store.entities().find((entity) => entity.id === 'p1')!;
  };

  /**
   * WHY: Every effect reads `activeHazards`, so the engine must stamp it each tick and clear it once
   * the unit leaves. A stale stamp would keep a drone slowed or jammed after it escaped the zone.
   */
  it('stamps hazard membership each tick and clears it after the unit leaves', () => {
    const well: ArenaHazardZone = { id: 'hazard-0', kind: 'GRAVITY_WELL', center: { x: 400, y: 700 }, radius: 60 };
    startWith(createUnit('p1'), [well]);
    expect(playerAfterTick(0.05).activeHazards).toEqual(['GRAVITY_WELL']);

    store.updateEntity('p1', { position: { x: 400, y: 600 } });
    expect(playerAfterTick(0.05).activeHazards).toEqual([]);
  });

  /**
   * WHY: The roadmap promise is a 40% topSpeed cut. A drone that enters a well at full speed must be
   * clamped on the very next tick, not keep its momentum through the zone.
   */
  it('clamps a full-speed drone to the well speed cap on the next tick', () => {
    const well: ArenaHazardZone = { id: 'hazard-0', kind: 'GRAVITY_WELL', center: { x: 400, y: 700 }, radius: 60 };
    startWith(createUnit('p1', { velocity: { x: 0, y: -230 } }), [well]);
    const slowed = playerAfterTick(0.05);
    expect(Math.hypot(slowed.velocity.x, slowed.velocity.y)).toBeLessThanOrEqual(
      230 * COMBAT_CONFIG.HAZARDS.GRAVITY_WELL_SPEED_MULT + 1e-6
    );
  });

  /**
   * WHY: Jammers must starve the reactor by exactly the documented multiplier. A drone with zero
   * drain isolates regen, so the expected energy is exact.
   */
  it('halves player energy regeneration inside a jammer', () => {
    const jammer: ArenaHazardZone = { id: 'hazard-0', kind: 'EMP_JAMMER', center: { x: 400, y: 700 }, radius: 70 };
    startWith(createUnit('p1'), [jammer]);
    const jammed = playerAfterTick(0.1);
    expect(jammed.stats.energy).toBeCloseTo(50 + 10 * COMBAT_CONFIG.HAZARDS.JAMMER_ENERGY_REGEN_MULT * 0.1, 6);

    store.reset();
    startWith(createUnit('p1'), []);
    expect(playerAfterTick(0.1).stats.energy).toBeCloseTo(51, 6);
  });

  /**
   * WHY: A jammed observer must lose locks it would otherwise hold. An enemy at 300 units sits inside
   * a clean 400 sensor but outside the jammed 240, so only the jam explains a lost lock.
   */
  it('drops sensor locks beyond the jammed range', () => {
    const observer = createUnit('p1', { position: { x: 400, y: 600 } });
    const enemy = createUnit('e1', { type: 'ENEMY', position: { x: 400, y: 300 } });
    expect(sensor.getEnemiesInRadar(observer, [observer, enemy], [])).toHaveLength(1);
    const jammedObserver = { ...observer, activeHazards: ['EMP_JAMMER' as const] };
    expect(sensor.getEnemiesInRadar(jammedObserver, [jammedObserver, enemy], [])).toHaveLength(0);
  });

  describe('Gravity Well steering', () => {
    const well: ArenaHazardZone = { id: 'hazard-0', kind: 'GRAVITY_WELL', center: { x: 400, y: 340 }, radius: 50 };

    /**
     * WHY: Units should route around a well when a side lane exists instead of plowing through and
     * losing 40% speed. Heading straight north into a well must bend the chosen direction sideways.
     */
    it('bends a unit around a well that sits on its path', () => {
      const unit = createUnit('p1', { position: { x: 400, y: 420 }, velocity: { x: 0, y: -230 }, state: 'PURSUING' });
      const map = steering.evaluateContextMap(unit, { x: 0, y: -230 }, [], [unit], [well]);
      expect(Math.max(...map.danger)).toBeGreaterThan(0);
      expect(Math.abs(map.selectedDirection.x)).toBeGreaterThan(0.2);
      expect(map.selectedDirection.y).toBeLessThan(0);
    });

    /**
     * WHY: Well danger is soft by design. When the only way to the goal is through the well, the
     * forward slot must still score above zero so a unit can chase a target that parked inside.
     */
    it('keeps the straight-in slot open even at the rim', () => {
      const unit = createUnit('p1', { position: { x: 400, y: 391 }, state: 'PURSUING' });
      const map = steering.evaluateContextMap(unit, { x: 0, y: -230 }, [], [unit], [well]);
      const northSlot = 12; // angle 3π/2 points to -y
      // One unit from the rim: (1 - 1/48)^2 * 0.35, close to the full soft weight.
      expect(map.danger[northSlot]).toBeCloseTo(COMBAT_CONFIG.HAZARDS.GRAVITY_WELL_DANGER_WEIGHT * (47 / 48) ** 2, 6);
      expect(map.scores[northSlot]).toBeGreaterThan(0);
    });

    /**
     * WHY: A unit already inside a well must be free to leave in any direction. If the well kept
     * adding danger from inside, the unit could stall at its center and never escape.
     */
    it('adds no well danger to a unit already inside', () => {
      const unit = createUnit('p1', { position: { x: 400, y: 340 }, state: 'PURSUING' });
      const map = steering.evaluateContextMap(unit, { x: 0, y: -230 }, [], [unit], [well]);
      expect(Math.max(...map.danger)).toBe(0);
      expect(map.selectedDirection).toEqual({ x: 0, y: -1 });
    });

    /**
     * WHY: Jammers are deliberately not avoided (stealth builds may want to hide in one). Only
     * Gravity Wells may add steering danger.
     */
    it('ignores jammer zones in steering', () => {
      const jammer: ArenaHazardZone = { ...well, kind: 'EMP_JAMMER' };
      const unit = createUnit('p1', { position: { x: 400, y: 420 }, velocity: { x: 0, y: -230 }, state: 'PURSUING' });
      const map = steering.evaluateContextMap(unit, { x: 0, y: -230 }, [], [unit], [jammer]);
      expect(Math.max(...map.danger)).toBe(0);
    });
  });
});
